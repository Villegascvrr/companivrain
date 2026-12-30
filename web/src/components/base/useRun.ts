import type { Op } from "../../lib/github/saver";
import { useBrain } from "../../store";
import { toast, toastError } from "./Toast";

// Saves one operation, or several as one change that is done whole or not at all. Says so, and offers to undo it.
export const useRun = () => {
  const { save } = useBrain();
  const all = (ops: Op | Op[], now: boolean) => save(ops, now);
  return async (ops: Op | Op[], done: string, undo?: Op | Op[], now = false): Promise<boolean> => {
    try {
      await all(ops, now);
      toast(done, undo && (() => void all(undo, now).catch(toastError)));
      return true;
    } catch (e) {
      toastError(e);
      return false;
    }
  };
};
