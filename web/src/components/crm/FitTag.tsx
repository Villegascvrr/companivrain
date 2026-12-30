import React from "react";
import { fitAbout, fitName, fitPlace } from "../../lib/tables/columns";

// How well a company fits. The first level of the list is the best one and has the colour of A.
const COLOURS = ["a", "b", "c"];
export const FitTag: React.FC<{ fit: string }> = ({ fit }) => <span className={`tag fit fit-${fit ? COLOURS[fitPlace(fit)] ?? "c" : "none"}`} title={fitAbout(fit)}>{fit ? `Fit ${fitName(fit)}` : "No fit"}</span>;
