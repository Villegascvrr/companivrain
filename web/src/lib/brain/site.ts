// The public page is part of the example. A brain of your own does not have it (scripts/start.py takes it out). The tests
// run without Vite, which is what answers this.
export const hasSite = (() => {
  try {
    return Object.keys(import.meta.glob("../../site/Site.tsx")).length > 0;
  } catch {
    return false;
  }
})();
