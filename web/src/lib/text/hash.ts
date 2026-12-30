import { useEffect, useState } from "react";

// What the address says after the hash. By itself, so the public page does not bring the app to read it.
const readHash = () => window.location.hash || "#/";
export const useHash = () => {
  const [hash, setHash] = useState(readHash);
  useEffect(() => {
    const on = () => setHash(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
};
