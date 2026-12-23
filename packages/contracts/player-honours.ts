import { z } from "zod";

// Plan 27, R1 (#1721): what the real players won before the career, as the
// content and the copy of each career hold it. A competition is kept once and
// the players point at it by its place in the list.

const text = z.string().min(1);

/** From the most to the least important. */
export const HONOUR_EVENTS = ["worlds", "msi", "firstStand", "league"] as const;
export const AWARD_KINDS = [
	"leagueMvp",
	"finalsMvp",
	"allPro1",
	"allPro2",
	"allPro3",
] as const;
export type AwardKind = (typeof AWARD_KINDS)[number];

const finalist = z.strictObject({
	/** Its name of that time. */
	name: text,
	/** The present club: the id of its team while it plays in a top league. */
	id: text,
});

const competition = z.strictObject({
	year: z.int().positive(),
	event: z.enum(HONOUR_EVENTS),
	/** Its name of that time, one for each split: `EU LCS 2018 Spring`. */
	name: text,
	/** Absent without a final on record; its awards still count. */
	champion: finalist.exactOptional(),
	runnerUp: finalist.exactOptional(),
});
export type HonourCompetition = z.output<typeof competition>;

const index = z.int().min(0);
const playerHonours = z
	.strictObject({
		player: text,
		/** Only of the competitions the player played a game of (D1). */
		titles: z.array(index),
		lostFinals: z.array(index),
		awards: z.array(z.tuple([index, z.enum(AWARD_KINDS)])),
		/** Years with 20 or more games in main leagues. */
		starterYears: z.array(z.int().positive()),
	})
	.refine(
		({ titles, lostFinals }) =>
			new Set([...titles, ...lostFinals]).size ===
			titles.length + lostFinals.length,
		{ message: "A competition is won or its final lost, once" },
	)
	.refine(
		({ awards }) =>
			new Set(awards.map((award) => award.join())).size === awards.length,
		{ message: "An award is given once in a competition" },
	);

/** Who won nothing and was never a starter is left out. */
export const realHonours = z
	.strictObject({
		competitions: z.array(competition),
		players: z.array(playerHonours),
	})
	.refine(
		({ competitions, players }) =>
			players.every(
				({ titles, lostFinals, awards }) =>
					titles.every((at) => competitions[at]?.champion) &&
					lostFinals.every((at) => competitions[at]?.runnerUp) &&
					awards.every(([at]) => competitions[at]),
			),
		{ message: "An honour is of a competition of the list" },
	);
export type RealHonours = z.output<typeof realHonours>;
