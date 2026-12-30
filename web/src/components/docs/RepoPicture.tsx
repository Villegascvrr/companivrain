import React, { useEffect, useState } from "react";
import { Download, FileText } from "lucide-react";
import { bytesOf, downloadData, extOf, isPicture, KINDS, sizeOf } from "../../lib/docs/files";
import { resolveLink } from "../../lib/docs/docs";
import { fileHref, useBrain } from "../../store";
import { toastError } from "../base/Toast";
import { Ico } from "../base/ui";

// The address of a picture of the brain: undefined while it is read, null if it is not there.
const usePicture = (path: string | null): string | null | undefined => {
  const { read, blobOf, sha, stamp } = useBrain();
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  const at = path ? stamp(path) : "";
  useEffect(() => {
    if (!sha) return;
    let alive = true;
    (path && isPicture(path) && blobOf(path) ? read(path) : Promise.resolve(null)).then((u) => alive && setUrl(u), () => alive && setUrl(null));
    return () => void (alive = false);
  }, [path, at, !!sha]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
};

// A picture inside a document. A click shows it in its own page, with its size and the button to download it.
export const RepoPicture: React.FC<{ src: string; alt?: string; title?: string; width?: string | number; from: string }> = ({ src, alt, title, width, from }) => {
  const path = resolveLink(from, src)?.path ?? null;
  const url = usePicture(path);
  if (url === undefined) return <span className="doc-picture"><span className="picture-wait" aria-label="Loading a picture" /></span>;
  if (url === null) return <span className="doc-picture"><span className="missing">{alt ? `${alt}. ` : ""}The picture {path} is not in the brain.</span></span>;
  return <a className="doc-picture" href={fileHref(path!)} title={title ?? "See it on its own"}><img src={url} alt={alt ?? ""} width={width} /></a>;
};

// A picture, a PDF or any other file that is not text, on its own page.
export const FileCard: React.FC<{ path: string; data: string }> = ({ path, data }) => {
  const name = path.split("/").pop()!;
  const kind = KINDS[extOf(path)]?.name ?? "File";
  const size = data.startsWith("data:") ? sizeOf(bytesOf(data).length) : null;
  return (
    <div className="file-card">
      {isPicture(path) ? <img src={data} alt={name} /> : <div className="file-sheet"><Ico i={FileText} size={28} /></div>}
      <div className="file-foot">
        <span className="muted small">{[kind, size, path].filter(Boolean).join(" · ")}</span>
        <button className="primary" onClick={() => void downloadData(name, data).catch(toastError)}><Ico i={Download} size={15} /> Download</button>
      </div>
      {!isPicture(path) && <p className="muted small">It opens in the program of your computer. Your agent reads what it says, so you can also ask it.</p>}
    </div>
  );
};
