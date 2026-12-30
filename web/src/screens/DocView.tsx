import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, FileText, History, MessageSquareText, Star } from "lucide-react";
import { CommentForm, CommentLine } from "../components/docs/CommentOn";
import { DocNotice } from "../components/docs/DocNotice";
import { RecordedCall } from "../components/meetings/RecordedCalls";
import { AskAgent, PageHelp } from "../components/first/Guide";
import { Backlinks, Outline } from "../components/docs/Links";
import { Markdown } from "../components/docs/Markdown";
import { meetingInCrm, MeetingToCrm } from "../components/meetings/MeetingToCrm";
import { PageMenu } from "../components/docs/PageMenu";
import { FileCard } from "../components/docs/RepoPicture";
import { Skeleton } from "../components/base/Skeleton";
import { TableView } from "../components/tables/TableView";
import { TranscriptView, TwinBar, twinToOpen } from "../components/docs/Translation";
import { Versions } from "../components/docs/Versions";
import { Blank, Ico } from "../components/base/ui";
import { commentsOn } from "../lib/docs/comments";
import { useCrm } from "../lib/crm/crm";
import { isBinary } from "../lib/docs/files";
import { readable } from "../lib/text/dates";
import { firstSentence, readOnly, sectionOf, splitFront, splitPinned, titleOf } from "../lib/docs/docs";
import { linksOf, useLibrary } from "../lib/docs/library";
import { useLocal } from "../lib/screen/local";
import { noteRecent } from "../lib/screen/recents";
import { stateOf } from "../lib/meetings/meetings";
import { tableAt } from "../lib/tables/tables";
import { editHelper, HELPER } from "./work/helpers";
import { TRANSCRIPT } from "../lib/docs/twins";
import { useFile } from "../lib/screen/useFile";
import { companyHref, editHref, fileHref, useBrain, useFavourites } from "../store";
import { companiesIn, findHeading } from "./docs";
import { useReading } from "./doc/useReading";
import "./docs.css";

// Where this document leads: the ones it links to and the companies it names.
const LinksOut: React.FC<{ path: string }> = ({ path }) => {
  const lib = useLibrary();
  const crm = useCrm();
  const { titleFor, blobOf } = useBrain();
  const d = lib?.byPath.get(path);
  const docs = useMemo(() => (d ? linksOf(d).filter((p) => blobOf(p)) : []), [d, blobOf]);
  const companies = useMemo(() => (d && crm ? companiesIn(d, crm.companies, crm.people) : []), [d, crm]);
  if (!docs.length && !companies.length) return null;
  return (
    <section className="backlinks no-print">
      <h3>Leads to <span className="count">{docs.length + companies.length}</span></h3>
      {docs.map((p) => <a key={p} className="backlink" href={fileHref(p)}><span>{titleFor(p)}</span> <span className="muted small">{sectionOf(p)}</span></a>)}
      {companies.length > 0 && <div className="named">{companies.map((c) => <a key={c.company_id} className="chip" href={companyHref(c.company_id)}>{c.name}</a>)}</div>}
    </section>
  );
};

// "Correct or clarify", with the words that were selected.
const Corrections: React.FC<{ path: string }> = ({ path }) => {
  const crm = useCrm();
  const [quote, setQuote] = useState<string | null>(null);
  const open = commentsOn(crm?.comments ?? [], path).filter((c) => c.status === "open");
  return (
    <section className="comment-on doc-comments no-print">
      {open.map((c) => <CommentLine key={c.comment_id} c={c} about={c.quote ? <>on "{firstSentence(c.quote, 90)}"</> : undefined} />)}
      {quote === null ? (
        // The selection is read before the click takes it away.
        <button className="link small comment-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => setQuote(window.getSelection()?.toString().trim().slice(0, 300) ?? "")} title="Select the words first to say which ones. The agent corrects it in the brain">
          <Ico i={MessageSquareText} size={14} /> Correct or clarify
        </button>
      ) : (
        <>
          {quote && <blockquote className="muted small">{quote}</blockquote>}
          <CommentForm where={path} quote={quote} onClose={() => setQuote(null)} placeholder={'What is wrong or missing in this document. "The price changed in March", "she said May".'} />
        </>
      )}
    </section>
  );
};

const Doc: React.FC<{ path: string; anchor: string | null }> = ({ path, anchor }) => {
  const { session, blobOf, titleFor } = useBrain();
  const { favourites, toggle } = useFavourites();
  const text = useFile(path);
  const [versions, setVersions] = useState(false);
  const [folded, setFolded] = useLocal("pinned-folded", false);
  const crm = useCrm();
  const [toCrm, setToCrm] = useState(false);
  const [automatic, setAutomatic] = useState<string | null>(null);
  const call = TRANSCRIPT.test(path);
  const meeting = crm?.meetings.find((m) => m.path === path);
  // A meeting that is written down and that the contacts do not have yet.
  const inCrm = crm && meeting && !meeting.off && stateOf(meeting) === "held" ? meetingInCrm(crm, meeting) : null;
  const loose = !!inCrm && !inCrm.contact;
  const page = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const loaded = typeof text === "string";
  const doc = path.endsWith(".md");
  const title = titleFor(path);

  useEffect(() => {
    if (loaded && doc) noteRecent({ href: fileHref(path), title, kind: "Document" });
  }, [loaded, doc, path, title]);
  // How tall the bar at the top is, so a heading never stops behind it.
  useEffect(() => {
    if (!bar.current) return;
    const watch = new ResizeObserver(() => page.current?.style.setProperty("--doc-bar", `${bar.current?.offsetHeight ?? 0}px`));
    watch.observe(bar.current);
    return () => watch.disconnect();
  }, [loaded]);
  // To the heading of the link. The text is painted a moment later, because its engine loads apart.
  useEffect(() => {
    if (!anchor || !loaded) return;
    let tries = 0;
    const look = () => {
      const heads = [...(page.current?.querySelectorAll<HTMLElement>(".md :is(h1, h2, h3, h4)") ?? [])];
      const at = findHeading(heads.map((h) => h.textContent ?? ""), anchor);
      if (at >= 0) heads[at].scrollIntoView({ block: "start" });
      if (at >= 0 || ++tries > 30) clearInterval(id);
    };
    const id = setInterval(look, 100);
    return () => clearInterval(id);
  }, [anchor, loaded]);

  const reading = useReading(path);

  const github = session?.kind === "github" ? `https://github.com/${session.repo}/blob/main/${encodeURI(path)}` : null;
  if (text === undefined) return <Skeleton page lines={14} />;
  if (text === null)
    return (
      <div className="page">
        <Blank i={FileText} title="This document is not in the app" action={<><a className="btn" href="#/app/documents">All the documents</a>{github && <a className="btn" href={github} target="_blank" rel="noreferrer">Look in GitHub</a>}</>}>
          {path} may have been moved or removed, or it is a file of the repository that the app does not show.
        </Blank>
      </div>
    );

  const table = /\.(csv|tsv)$/.test(path);
  const { fields, body } = doc ? splitFront(text) : { fields: {} as Record<string, string>, body: text };
  const { pinned, rest } = splitPinned(doc ? body : "");
  const locked = readOnly(path) || !!tableAt(path) || !(doc || table);
  const starred = favourites.includes(path);
  const ofCampaign = path.match(/^campaigns\/([^/]+)\/messages\/(.+)\.md$/);
  return (
    <div ref={page} className={`page doc-view ${table ? "wide" : ""}`}>
      <div ref={bar} className="doc-bar">
        <div className="crumbs">{sectionOf(path)} <Ico i={ChevronRight} size={14} /> <b>{title}</b> <PageHelp /></div>
        <div className="actions">
          <AskAgent />
          {ofCampaign && <a className="btn" href={`#/app/campaign/${ofCampaign[1]}?open=text:${ofCampaign[2]}`}>See it with a real row</a>}
          {loose && <button onClick={() => setToCrm(true)} title="Its contact, and a follow-up for each thing that was agreed">Add to the CRM</button>}
          {doc && !readOnly(path) && !ofCampaign && <a className="btn" href={`#/app/meeting/${encodeURI(path)}`} title="Mark it and write notes during a call, without touching the document">Meeting mode</a>}
          <button className={`star ${starred ? "on" : ""}`} aria-pressed={starred} onClick={() => toggle(path)} title={starred ? "Remove from favourites" : "Add to favourites"} aria-label={starred ? "Remove from favourites" : "Add to favourites"}><Ico i={Star} className={starred ? "filled" : ""} /></button>
          {!isBinary(path) && <button className="versions-btn" onClick={() => setVersions(true)}>Versions</button>}
          {HELPER.test(path) && <a className="btn primary" href={editHelper(path)}>Edit</a>}
          {HELPER.test(path) ? null : readOnly(path) ? <span className="tag grey" title="It is changed in the repository">Read only</span> : !locked && <a className={doc ? "btn primary" : "btn"} href={editHref(path)}>{doc ? "Edit" : "Edit as text"}</a>}
          {(doc || table) && <PageMenu path={path} text={text} more={[{ t: "Versions", i: History, run: () => setVersions(true) }, ...(github ? [{ t: "See it in GitHub", i: ExternalLink, run: () => void window.open(github, "_blank", "noreferrer") }] : [])]} />}
        </div>
        {pinned && (
          <section className={`pinned ${folded ? "collapsed" : ""}`} aria-label="Always in sight">
            <button className="pinned-head" onClick={() => setFolded(!folded)} aria-expanded={!folded} title={folded ? "Unfold" : "Fold. It stays at the top"}>
              <span>Always in sight</span>
              <span className="pinned-arrow"><Ico i={folded ? ChevronRight : ChevronDown} size={14} /></span>
            </button>
            {!folded && <div className="pinned-body"><Markdown text={pinned} from={path} live={reading.live(pinned)} /></div>}
          </section>
        )}
      </div>
      {toCrm && meeting && <MeetingToCrm m={meeting} onClose={() => setToCrm(false)} />}
      {versions && <Versions path={path} current={text} onClose={() => setVersions(false)} />}
      {table ? <TableView path={path} text={text} /> : isBinary(path) ? <FileCard path={path} data={text} /> : !doc ? <pre className="plain-file">{text}</pre> : (
        <>
          <div className="meta">
            {fields.updated && <span>Updated {readable(fields.updated, { day: "numeric", month: "long", year: "numeric" })}</span>}
            {fields.source && <span title={fields.source}>From: {firstSentence(fields.source, 110)}</span>}
            {fields.status === "archived" && !call && <span className="tag grey">Archived, it is no longer true</span>}
          </div>
          {!/^#\s/m.test(body.slice(0, 300)) && <h1 className="doc-title">{titleOf(path, text)}</h1>}
          <DocNotice path={path} text={text} />
          {call ? <RecordedCall path={path} /> : <TwinBar path={path} text={text} onAutomatic={setAutomatic} />}
          {pinned && <div className="print-only"><Markdown text={pinned} from={path} /></div>}
          {call ? <TranscriptView path={path} text={text} /> : automatic !== null ? <Markdown text={automatic} from={path} /> : <div className="doc-text"><Markdown text={rest} from={path} live={reading.live(rest, pinned ?? "")} /></div>}
          {!call && reading.ui}
          {!call && <Outline text={rest} />}
          <Corrections path={path} />
          <LinksOut path={path} />
          {blobOf(path) && !readOnly(path) && <Backlinks path={path} />}
        </>
      )}
    </div>
  );
};

// A new document starts from nothing, or the text of the one before would be shown under its title.
export const DocView: React.FC<{ path: string; anchor: string | null }> = (props) => {
  const { files } = useBrain();
  // A document that is in two languages opens in the last one that was read.
  const twin = useMemo(() => (props.anchor ? null : twinToOpen(props.path, files.map((f) => f.path))), [props.path, props.anchor, files]);
  useEffect(() => {
    if (twin) location.replace(fileHref(twin));
  }, [twin]);
  return twin ? <Skeleton page lines={14} /> : <Doc key={props.path} {...props} />;
};
