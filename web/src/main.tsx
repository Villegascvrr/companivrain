import React, { Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Fallen } from "./components/base/Fallen";
import { useHash } from "./lib/text/hash";
import "@fontsource-variable/geist";
import "./styles.css";

// Two things in one page: the app at #/app and the public site everywhere else. Each one loads when it is opened.
const App = React.lazy(async () => {
  const [{ BrainProvider }, { App }] = await Promise.all([import("./store"), import("./App")]);
  return { default: () => <BrainProvider><App /></BrainProvider> };
});
// scripts/start.py takes the public site away from a brain of your own, and then the app is everything.
type SiteModule = { Site: React.FC<{ route: string }> };
const site: (() => Promise<SiteModule>) | undefined = Object.values(import.meta.glob<SiteModule>("./site/Site.tsx")).at(0);
const Site = site && React.lazy(() => {
  // It needs the example at once, so it comes at the same time. The files of a brain of your own never go in the page.
  if (__BRAIN_INSIDE__) void import("./lib/brain/exampleFiles").catch(() => undefined);
  return site().then((m) => ({ default: m.Site }));
});

const Root: React.FC = () => {
  const route = useHash().slice(1);
  return <Suspense fallback={null}>{Site && !/^\/app([/?]|$)/.test(route) ? <Site route={route} /> : <App />}</Suspense>;
};

// Inside a page of somebody else, a person could press here thinking that they press there.
const framed = window.top !== window.self;
createRoot(document.getElementById("root")!).render(<React.StrictMode><Fallen>{framed ? <p>This page does not open inside another one. <a href={location.href} target="_blank" rel="noreferrer">Open it</a></p> : <Root />}</Fallen></React.StrictMode>);

// The app opens with no signal, also from the home screen of a phone. Whoever only reads the public site downloads nothing.
const offline = () => {
  if (!/^#\/app([/?]|$)/.test(window.location.hash) && Site) return;
  window.removeEventListener("hashchange", offline);
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
};
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("hashchange", offline);
  window.addEventListener("load", offline);
}
