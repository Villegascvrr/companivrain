import React from "react";
import { troubles } from "../../lib/github/trouble";

// Around everything. After a new version of the page is published, one that was open asks for pieces that are no longer there,
// and without this the screen would be blank. What was typed is in the browser, so opening it again loses nothing.
export class Fallen extends React.Component<{ children: React.ReactNode }, { failed: boolean; why: string }> {
  state = { failed: false, why: "" };
  static getDerivedStateFromError(e: Error) {
    // Each browser says in its own way that a piece of the page is not there.
    const old = /dynamically imported module|importing a module|module script|loading chunk|preload/i.test(e?.message ?? "");
    return { failed: true, why: old ? "" : e?.message || "Something failed" };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="login">
        <div className="login-card" role="alert">
          <h1>This page has to be opened again</h1>
          {this.state.why && troubles().filter((t) => t.damaged).map((t) => <p key={t.path}><b>{t.path} {t.why}</b> Your agent can put it right.</p>)}
          <p className="muted">{this.state.why ? <>Something in it failed: {this.state.why.replace(/\.?$/, ".")} If it happens again, ask your agent to run <code>python3 scripts/validate.py</code>, which says what is wrong in the files of the brain.</> : "There is probably a new version of it."} What you have saved is saved, and what you were writing is kept in this browser.</p>
          <button className="primary" onClick={() => window.location.reload()}>Reload the page</button>
        </div>
      </div>
    );
  }
}
