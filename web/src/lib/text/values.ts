// Several values of a filter go in the address with "|" between them.
export const splitValues = (v: string | null) => (v ? v.split("|").map((x) => x.replace(/%7C/gi, "|")) : []);
export const joinValues = (vs: string[]) => vs.map((x) => x.replace(/\|/g, "%7C")).join("|");
