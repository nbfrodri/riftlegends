import { realProFightsSchema } from "@rift-legends/contracts/real-pro-fights";
import data from "./real/pro-fights.json";

/** The pros' fights from 14:00 by phase (#1471), checked against their contract on load. */
export const proFights = realProFightsSchema.parse(data);
