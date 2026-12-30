import { About } from "./About";
import { Next } from "./Next";
import { Player } from "./Player";
import type { Repo } from "./repo";
import { sessions } from "./sessions";

export function Watch({ repo, id }: { repo: Repo; id: string }) {
  return (
    <>
      <div className="s-title watch-top"><div className="s-in"><h1>Watch it work</h1><p>Seven conversations with Claude Code, and they play by themselves. The words are written by hand, and what happens between them really ran. <About repo={repo} /></p></div></div>
      <div className="s-in s-page"><Player key={id || sessions[0].id} repo={repo} id={id || sessions[0].id} /></div>
      <Next title="Now touch it yourself" href="#/app" go="Open the example">The app, with everything that this company knows. Change anything you like. Nothing is saved, and a reload puts it back.</Next>
    </>
  );
}
