import { useState } from "react";
import { toastError } from "../../components/base/Toast";
import { Conflict, type Op } from "../../lib/github/saver";
import type { NewDoc } from "../../lib/docs/templates";
import { editHref, fileHref, go, useBrain } from "../../store";

// Creates a document and opens it to write in. If there is one with that name, it says which.
export const useNewDoc = () => {
  const { save, blobOf } = useBrain();
  const [busy, setBusy] = useState(false);
  const [there, setThere] = useState<string | null>(null);
  // `first` goes in the same save, and then the text is written when what it names has its id.
  const create = async (d: NewDoc, label: string, done: () => void, kind = "", first: Op[] = [], text = () => d.text): Promise<boolean> => {
    if (blobOf(d.path)) {
      setThere(d.path);
      return false;
    }
    setBusy(true);
    try {
      await save([...first, { path: d.path, label, apply: (now) => {
        if (now !== null) throw new Conflict("There is already a document with that name.");
        return text();
      } }], true);
      done();
      // A preparation opens to be read first, because it already has things in it.
      go(kind === "prepare" ? fileHref(d.path) : editHref(d.path));
      return true;
    } catch (e) {
      toastError(e);
      setBusy(false);
      return false;
    }
  };
  return { create, busy, there };
};
