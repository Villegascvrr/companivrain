// Where the brain is read from and saved to. The app only knows this interface. There are two: the example, which lives in
// memory (example.ts), and a repository on GitHub (github.ts).

export type TreeItem = { path: string; sha: string };
export type Commit = { sha: string; message: string; author: string; date: string };
// Without content the file is removed. The content of a picture or of another file that is not text is its "data:" address,
// and that is also what `textAt` gives for it (lib/docs/files.ts).
export type NewFile = { path: string; content: string };

export interface Source {
  kind: "example" | "github";
  // The last commit of main.
  head(): Promise<string>;
  tree(commit: string): Promise<TreeItem[]>;
  blob(sha: string): Promise<string>;
  // A picture of the repository, as an address for <img>.
  image?(sha: string, path: string): Promise<string>;
  // A file as it was in a commit, or null if it did not exist.
  textAt(commit: string, path: string): Promise<string | null>;
  // Writes a commit on top of another one. Nobody sees it until main moves to it.
  write(parent: string, files: NewFile[], message: string): Promise<string>;
  // Moves main forward to a commit. Never forced: if main has moved since, it fails with 422.
  move(commit: string): Promise<void>;
  // Main is protected and does not take a commit from anybody, so it goes in with a pull request. Gives the commit that main has
  // then, or fails with Shut.
  through?(commit: string, title: string): Promise<string>;
  // Somebody asks to try again, so what was refused before is tried again too.
  again?(): void;
  // Is a commit part of the history that ends in `head`?
  contains(commit: string, head: string): Promise<boolean>;
  commits(limit: number, path?: string): Promise<Commit[]>;
  // If a commit moved a file to this path, where it was before. So the versions of a page go on through a move.
  renamedFrom?(commit: string, path: string): Promise<string | null>;
  // The files that a commit changed.
  filesOf(commit: string): Promise<string[]>;
}

export class SourceError extends Error {
  // `until` is when it can be asked again, if there is a limit.
  constructor(public status: number, message: string, public until?: number) {
    super(message);
  }
}

// Main does not take what the app saves, and trying again does not change it. The message says what somebody has to do.
export class Shut extends SourceError {}

// "Web (manolo): what changed" is how the app signs its commits. Anything else is signed by whoever wrote it.
export const authorOf = (c: Pick<Commit, "message" | "author">) => c.message.match(/^Web \(([\w-]+)\)/)?.[1] ?? c.author;
export const messageOf = (c: Pick<Commit, "message">) => c.message.replace(/^Web \([\w-]+\): /, "");
