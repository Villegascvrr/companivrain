import { About } from "./About";
import { Next } from "./Next";
import { Player } from "./Player";
import type { Repo } from "./repo";
import { sessions } from "./sessions";
import { Title } from "./Site";

export function Watch({ repo, id }: { repo: Repo; id: string }) {
  return (
    <>
      <Title a="Watch it" b="work">Seven conversations with Claude Code in the company of the example. The words are written by hand. What happens between them really ran, also the hooks, which are small scripts that Claude Code runs by itself.</Title>
      <div className="s-in s-page"><p className="s-made"><About repo={repo} /></p><Player key={id || sessions[0].id} repo={repo} id={id || sessions[0].id} /></div>
      <Next title="Now touch it yourself" href="#/app" go="Open the example">The app, with everything that this company knows. Change anything you like. Nothing is saved, and a reload puts it back.</Next>
    </>
  );
}
