import React, { useMemo, useState } from "react";
import { Archive, FileText, Plus, Search } from "lucide-react";
import { AskOne } from "../components/first/Guide";
import { Blank, Ico, PageHead } from "../components/base/ui";
import { twinOf } from "../lib/docs/twins";
import { setParams, useParam } from "../lib/screen/urlState";
import { useNarrow } from "../lib/screen/useNarrow";
import { fileHref, go, useBrain, useRoute } from "../store";
import { groupDocs } from "./docs";
import "./docs.css";

// Everything written, by folder and by title.
export const Documents: React.FC = () => {
  const narrow = useNarrow(); // the keyboard would cover the list
  const { files, titleFor, blobOf } = useBrain();
  const { params } = useRoute();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [archive, setArchive] = useParam("archive");
  const groups = useMemo(() => groupDocs(files.filter((f) => !twinOf(f.path, (p) => !!blobOf(p))).map((f) => ({ path: f.path, title: titleFor(f.path) })), q, !!archive), [files, titleFor, q, archive]);
  const n = groups.reduce((s, g) => s + g.docs.length, 0);
  const search = (v: string) => {
    setQ(v);
    setParams({ q: v.trim() || null });
  };
  return (
    <div className="page wide">
      <PageHead
        title="Documents"
        context={<><b>{n}</b> {n === 1 ? "document" : "documents"} in {groups.length} {groups.length === 1 ? "folder" : "folders"}{archive ? ", with the archive" : ""}. Meetings and campaigns have their own screens. To look inside the text, <a href="#/app/search">search</a>.</>}
        actions={<button className="primary" onClick={() => go("#/app/create?t=blank")}><Ico i={Plus} /> New page</button>}
      />
      <div className="toolbar">
        <input className="docs-filter" autoFocus={!narrow} value={q} onChange={(e) => search(e.target.value)} placeholder="Filter by name" aria-label="Filter by name" />
        <label className={`chk-pill ${archive ? "on" : ""}`}><input type="checkbox" checked={!!archive} onChange={(e) => setArchive(e.target.checked ? "1" : "")} /> <Ico i={Archive} size={14} /> Show the archive</label>
      </div>
      <div className="doc-groups">
        {groups.map(({ section, docs }) => (
          <section key={section} className="doc-group">
            <h3>{section} <span className="count">{docs.length}</span></h3>
            {docs.map((d) => <a key={d.path} className="doc-link" href={fileHref(d.path)}><Ico i={FileText} size={14} /><span>{d.title}</span></a>)}
          </section>
        ))}
      </div>
      {!n && (q.trim()
        ? <Blank i={Search} title="No document with that name" action={<a className="btn" href={`#/app/search?q=${encodeURIComponent(q.trim())}`}>Look for it inside the texts</a>}>Ctrl K also finds companies and people by their name.</Blank>
        : <Blank i={FileText} title="Nothing written yet" action={<AskOne page="documents" />}>Write the first document here, or ask the agent to write down what it learns.</Blank>)}
    </div>
  );
};
