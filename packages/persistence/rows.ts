import { z } from "zod";
import { isMalformedJson } from "./failure";

// What the store reads back from a career's file, checked with Zod (#972): a
// file is the user's, so a row that is not what this build writes throws
// instead of becoming a value of the wrong type.

/** A career whose rows are not what this build writes (#972). */
export class CareerUnreadable extends Error {
	constructor(cause: unknown) {
		super("The career's file holds rows this build does not write", {
			cause,
		});
	}
}

/**
 * Runs `read`, which only decodes what an earlier save wrote (#2070). Text
 * that is not JSON or not such a row is a damaged career. Any other error
 * goes on as it is: a lock or the disk says nothing of the file. Never run
 * the game's own rules in it: what they throw is a bug, not damage.
 */
export const readSaved = <T>(read: () => T): T => {
	try {
		return read();
	} catch (error) {
		if (
			error instanceof z.ZodError ||
			error instanceof SyntaxError ||
			isMalformedJson(error)
		)
			throw new CareerUnreadable(error);
		throw error;
	}
};

/** A saved fact: its type and position; its module reads the rest. */
const savedFact = z.looseObject({ type: z.string(), position: z.int() });

/** A fact from the JSON of the `facts` table. */
export const factOf = (json: unknown) =>
	readSaved(() => savedFact.parse(JSON.parse(z.string().parse(json))));

/** A row of `facts`, whose fact must be the one of its position. */
const factRow = z.object({ position: z.int(), fact: z.string() });

/** The fact of a row of the `facts` table with its key. */
export const factAt = (row: unknown) => {
	const { position, fact: json } = readSaved(() => factRow.parse(row));
	const fact = factOf(json);
	if (fact.position !== position)
		throw new CareerUnreadable("Fact position differs from its key");
	return fact;
};

/** A row with one integer column. */
export const position = z.object({ position: z.int() });
