import { z } from "zod";
import { leaguepediaProvenance } from "./real-contract-ends.ts";

// Plan 27, R1 and R4 (#1714): `content/real/player-honours.json`, what each real
// player won since 2011, written by `pnpm data:honours`. Only who played a game
// of the competition has its title or its lost final.

const text = z.string().min(1);

/** From the most to the least important. */
const honourEvents = ["worlds", "msi", "firstStand", "league"] as const;
export const honourAwards = [
	"leagueMvp",
	"finalsMvp",
	"allPro1",
	"allPro2",
	"allPro3",
] as const;

const competition = {
	year: z.int().positive(),
	event: z.enum(honourEvents),
	/** Its name of that time, one for each split: `EU LCS 2018 Spring`. */
	competition: text,
};
/** The team has its name of that time, like the clubs of the careers. */
const placing = z.strictObject({ ...competition, team: text });
const award = z.strictObject({ ...competition, award: z.enum(honourAwards) });
export type RealPlacing = z.output<typeof placing>;
export type RealAward = z.output<typeof award>;

const unique = (
	entries: readonly (RealPlacing | RealAward)[],
	key: (entry: RealPlacing | RealAward) => string,
) => new Set(entries.map(key)).size === entries.length;

const playerHonours = z
	.strictObject({
		id: text,
		titles: z.array(placing),
		lostFinals: z.array(placing),
		awards: z.array(award),
	})
	.refine(
		({ titles, lostFinals }) =>
			unique([...titles, ...lostFinals], (entry) => entry.competition),
		{ message: "A competition is won or its final lost, once" },
	)
	.refine(({ awards }) => unique(awards, (entry) => JSON.stringify(entry)), {
		message: "An award is given once in a competition",
	});
export type PlayerHonours = z.output<typeof playerHonours>;

export const realPlayerHonours = z.strictObject({
	provenance: leaguepediaProvenance,
	/** The season in play, the last one asked for. */
	season: z.int().positive(),
	/** Players without honours are left out. */
	players: z.array(playerHonours),
});
export type RealPlayerHonours = z.output<typeof realPlayerHonours>;
