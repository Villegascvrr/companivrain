import shapes from "../../../../scripts/data/keys.json";

// Keys do not go into the memory from the app either: what git saves once stays in its history. The same list as scripts/keys.py.
const SHAPES = shapes.map((s) => ({ what: s.what, shape: new RegExp(s.shape) }));
export const keyIn = (text: string) => SHAPES.find((s) => s.shape.test(text))?.what ?? null;
