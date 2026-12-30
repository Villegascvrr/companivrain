// The pictures of the repository around this folder, put into the page when it is built, for the logo of the example.
const found = import.meta.glob<string>(["../../../../*.{svg,png,jpg,jpeg,webp}", "../../../../{brand,context,playbooks,notes}/**/*.{svg,png,jpg,jpeg,webp}"], { query: "?url", import: "default", eager: true });
export const insideImages: Record<string, string> = Object.fromEntries(Object.entries(found).map(([p, url]) => [p.replace("../../../../", ""), url]));
