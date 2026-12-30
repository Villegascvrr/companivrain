import type { Repo } from "./repo";

/** Said once on every page, where the example shows for the first time, so that nobody has to guess what that name is. */
export const About = ({ repo, more = "" }: { repo: Repo; more?: string }) => {
  const { company, what, example_note } = repo.config;
  return <><b>{company}</b> is the company of the example. "{what.replace(/\.$/, "")}." {example_note} {more}</>;
};
