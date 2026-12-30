import { config } from "../../lib/brain/config";
import { today } from "../../lib/text/dates";

// Hours in the time zone of somebody else. A "wall" is what a clock on the wall says there: a day and an hour without a zone,
// kept as the milliseconds they would be in UTC, so that two of them can be compared and subtracted.
export type Wall = number;
export const MINUTE = 60_000;
export const DAY = 86_400_000;

export const wall = (day: string, time = "00:00"): Wall => Date.parse(`${day}T${/^\d\d:\d\d/.test(time) ? time.slice(0, 5) : "00:00"}:00Z`);
export const dayOfWall = (w: Wall) => new Date(w).toISOString().slice(0, 10);
export const timeOfWall = (w: Wall) => new Date(w).toISOString().slice(11, 16);

const formats = new Map<string, Intl.DateTimeFormat | null>();
const formatOf = (zone: string) => {
  let f = formats.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-GB", { timeZone: zone || undefined, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch {
      f = null;
    }
    formats.set(zone, f);
  }
  return f;
};
export const isZone = (zone: string) => formatOf(zone) !== null;

// What the wall says in a zone at a moment. A zone that does not exist, or none, is the one of this browser.
export const wallIn = (zone: string, moment: number): Wall => {
  const p = Object.fromEntries((formatOf(zone) ?? formatOf("")!).formatToParts(moment).map((x) => [x.type, x.value]));
  return wall(`${p.year}-${p.month}-${p.day}`, `${p.hour}:${p.minute}`);
};
export const momentOf = (w: Wall, zone: string) => {
  const guess = w - (wallIn(zone, w) - w);
  return guess - (wallIn(zone, guess) - w);
};

// brain.json can say where the team is and, in an example that lives on a fixed day, also the hour.
export const teamZone = () => config().timezone ?? "";
// This moment, on the day of the company.
export const clock = (at = config().now): number => momentOf(wall(today(), at ?? timeOfWall(wallIn(teamZone(), Date.now()))), teamZone());
