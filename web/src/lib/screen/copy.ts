import { toast } from "../../components/base/Toast";

export const copyText = async (text: string, done = "Copied") => {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
    return true;
  } catch {
    toast("It could not be copied. Select it and copy it by hand.", undefined, true);
    return false;
  }
};
