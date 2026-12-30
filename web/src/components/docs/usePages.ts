import { stampFront } from "../../lib/docs/docs";
import { readLocal, writeLocal } from "../../lib/screen/local";
import { archived, folderPath, mayName, type Move, opsMove, restored } from "../../lib/docs/pages";
import { readRecents } from "../../lib/screen/recents";
import { Conflict, type Op } from "../../lib/github/saver";
import { editHref, fileHref, go, useBrain } from "../../store";
import { toast, toastError } from "../base/Toast";

// What can be done with a whole page: rename it, move it, archive it, copy it. Each one is one save, says what it did, and can
// be taken back.
export const usePages = () => {
  const { tree, read, save, titleFor, blobOf, me } = useBrain();
  // The page that is open, the favourites and the recent ones go with it.
  const follow = (from: string, to: string) => {
    const favourites = readLocal<string[]>("favourites", []);
    if (favourites.includes(from)) writeLocal("favourites", favourites.map((p) => (p === from ? to : p)));
    writeLocal("recents", readRecents().map((r) => (r.href === fileHref(from) ? { ...r, href: fileHref(to) } : r)));
    if (location.hash.split("?")[0] === fileHref(from)) location.replace(fileHref(to));
  };
  const move = async (m: Omit<Move, "label">, label: string, done: string): Promise<boolean> => {
    try {
      const paths = tree.map((i) => i.path).filter(mayName);
      const texts = new Map(await Promise.all(paths.map(async (p) => [p, await read(p)] as const)));
      const { ops, undo, touched } = opsMove(texts, { ...m, label });
      await save(ops, true);
      if (m.from !== m.to) follow(m.from, m.to);
      const links = touched.length ? `. ${touched.length === 1 ? "One place that named it is corrected" : `${touched.length} places that named it are corrected`}` : "";
      toast(`${done}${links}`, () => void save(undo, true).then(() => m.from !== m.to && follow(m.to, m.from)).catch(toastError));
      return true;
    } catch (e) {
      toastError(e);
      return false;
    }
  };
  const make = async (path: string, text: string, label: string, done: string, open: "read" | "edit" | null) => {
    if (blobOf(path)) return void toastError(new Conflict("There is already a page with that name there."));
    const op: Op = { path, label, apply: (now) => { if (now !== null) throw new Conflict("There is already a page with that name there."); return text; } };
    try {
      await save(op, true);
      if (open) go(open === "edit" ? editHref(path) : fileHref(path));
      toast(done, () => void save({ path, label: `undo ${label}`, apply: (now) => { if (now !== text) throw new Conflict("It has been changed since. Archive it from its menu."); return ""; } }, true).catch(toastError));
    } catch (e) {
      toastError(e);
    }
  };
  return {
    move,
    archive: (path: string) => move({ from: path, to: archived(path), status: "archived" }, `archive "${titleFor(path)}"`, `"${titleFor(path)}" is in the archive`),
    restore: (path: string) => move({ from: path, to: restored(path), status: "live" }, `bring back "${titleFor(path)}"`, `"${titleFor(path)}" is back in ${folderPath(restored(path).split("/").slice(0, -1).join("/"))}`),
    make,
    stamp: (text: string) => stampFront(text, me),
  };
};
