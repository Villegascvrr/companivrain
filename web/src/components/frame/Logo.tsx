import React, { useEffect, useState } from "react";
import { config } from "../../lib/brain/config";
import { useBrain } from "../../store";

// The logo of the company: `logo` in brain.json, the path of an image in the repository. Without one, or if it cannot be
// read, the picture of the app.
export const useLogo = (): string | null => {
  const { source, blobOf, sha } = useBrain();
  const path = (sha && (config() as { logo?: string }).logo) || "";
  const file = path ? blobOf(path)?.sha : undefined;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!path) return;
    let alive = true;
    const inside = __BRAIN_INSIDE__ && source?.kind === "example" ? import("../../lib/brain/insideImages").then((m) => m.insideImages[path] ?? null) : null;
    void (inside ?? (file && source?.image ? source.image(file, path) : Promise.resolve(null))).then((u) => alive && setUrl(u), () => undefined);
    return () => {
      alive = false;
    };
  }, [path, file, source]);
  return url;
};

export const Logo: React.FC<{ size?: number }> = ({ size = 24 }) => {
  const url = useLogo();
  const [broken, setBroken] = useState<string | null>(null);
  const own = url && url !== broken;
  return <img src={own ? url : `${import.meta.env.BASE_URL}favicon.svg`} alt="" width={own ? size : 20} height={own ? size : 20} className={own ? "own-logo" : ""} onError={() => setBroken(url)} />;
};
