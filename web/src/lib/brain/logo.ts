import { config } from "./config";
import { useFile } from "../screen/useFile";

// The logo of the company, for an <img>. An SVG is never put inside the page, only shown as a picture, so whatever it has
// inside does not run.
export const LOGO_PATH = "brand/logo.svg";
export const LOGO_MAX = 100_000;
export const asImage = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
// The address of the logo, or null while there is none.
export const useLogo = (path = config().logo ?? ""): string | null => {
  const inside = /\.svg$/i.test(path);
  const text = useFile(inside ? path : "");
  if (inside) return text ? asImage(text) : null;
  return path.startsWith("web/public/") ? path.slice("web/public/".length) : null;
};
// What is wrong with a file that somebody chose, or null. What comes back is the text to save.
export const readLogo = (text: string): { svg: string } | { wrong: string } => {
  const svg = text.replace(/^\uFEFF/, "").trim();
  if (!/<svg[\s>]/i.test(svg)) return { wrong: "This file is not an SVG." };
  if (svg.length > LOGO_MAX) return { wrong: `It is ${Math.ceil(svg.length / 1000)} KB, and a logo can have ${LOGO_MAX / 1000} at most. Export it again, simpler.` };
  if (/<script|<foreignObject|\son\w+\s*=/i.test(svg)) return { wrong: "It has code inside, so it is not used. Export it again as a plain SVG." };
  return { svg: `${/xmlns\s*=/.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"')}\n` };
};
