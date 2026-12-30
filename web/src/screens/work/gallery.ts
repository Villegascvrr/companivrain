import { parseRoutines, type Routine } from "./routines";

// The routines that come with an empty brain, to start a new one from them. Put into the page when it is built.
const found = import.meta.glob<string>("../../../../blank/routines/routines.json", { query: "?raw", import: "default", eager: true });
export const GALLERY: Routine[] = Object.values(found).flatMap((text) => parseRoutines(text) ?? []);
