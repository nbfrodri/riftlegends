import { z } from "zod";

// What the store reads back from a career's file, checked with Zod (#972): a
// file is the user's, so a row that is not what this build writes throws
// instead of becoming a value of the wrong type.

/** A saved fact: its type and position; its module reads the rest. */
const savedFact = z.looseObject({ type: z.string(), position: z.int() });

/** A fact from the JSON of the `facts` table. */
export const factOf = (json: unknown) =>
	savedFact.parse(JSON.parse(z.string().parse(json)));

/** A row with one integer column. */
export const position = z.object({ position: z.int() });
