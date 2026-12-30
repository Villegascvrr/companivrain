import { useEffect, useState } from "react";
import { useBrain } from "../../store";
import { parseRows, type Row } from "../tables/csv";
import { isScreen } from "../text/address";
import { today } from "../text/dates";
import { Conflict, type Op } from "../github/saver";
import { oneLine, opAdd, opRemove, VIEWS } from "../tables/tables";
import { useRetry } from "../screen/useFile";

// crm/views.csv: a view is a screen with its filters, saved as a link. The ones without an owner are for everybody.

export const useViews = (person?: string): Row[] => {
  const { read, stamp, blobOf } = useBrain();
  const at = stamp(VIEWS.path);
  const { attempt, again } = useRetry();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let alive = true;
    let stop = () => {};
    (blobOf(VIEWS.path) ? read(VIEWS.path).then(parseRows) : Promise.resolve([])).then((r) => alive && setRows(r), () => alive && (stop = again()));
    return () => {
      alive = false;
      stop();
    };
  }, [at, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only what opens a screen of the app, because the file can say anything. In the order given in Settings, and the new ones at the end.
  const place = (v: Row) => Number(v.position) || 1e6;
  return rows.filter((v) => isScreen(v.link) && (!person || !v.owner || v.owner === person)).sort((a, b) => place(a) - place(b));
};
export const opNewView = (name: string, link: string, owner: string): Op =>
  opAdd(VIEWS, { name: oneLine(name), link, owner, created: today() }, `view "${oneLine(name)}"`, (all) => {
    if (!isScreen(link)) throw new Conflict("A view can only open a screen of the app.");
    if (all.some((v) => v.name === oneLine(name))) throw new Conflict(`There is already a view called "${oneLine(name)}".`);
  });
export const opRemoveView = (v: Row): Op => opRemove(VIEWS, v.view_id, `remove the view "${v.name}"`);
