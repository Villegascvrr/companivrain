// What is copied for an agent and is not ours goes between « and », on one line and without what cannot be seen, as in scripts/outside.py.
export const flat = (text: string) => text.replace(/(?![\n\t])[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Cn}]/gu, "").replace(/«/g, "“").replace(/»/g, "”").split(/\s+/u).filter(Boolean).join(" ");
export const quoted = (text: string) => (text.trim() ? `«${flat(text)}»` : "");
