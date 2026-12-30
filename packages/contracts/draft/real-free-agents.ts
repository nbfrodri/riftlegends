import { z } from "zod";
import { isBirthDate } from "../age.ts";
import { COUNTRY_CODES } from "../country-codes.ts";
import { ROLES } from "../roles.ts";
import { pastRating } from "./past-rating.ts";
import { leaguepediaProvenance } from "./real-contract-ends.ts";

// Plan 53, R1-R3 and R8 (#1799): `content/real/free-agents.json`, the real
// players without a team, written by `pnpm data:free-agents`. Only sporting
// facts: the last year of each one, never why there was no other.

const text = z.string().min(1);
const year = z.int().min(2011);
const level = z.int().min(0).max(100);

export const realFreeAgent = z
	.strictObject({
		id: text,
		handle: text,
		/** Top league of the region where they last played. */
		region: text,
		role: z.enum(ROLES),
		nationality: z
			.string()
			.refine((code) => COUNTRY_CODES.has(code))
			.exactOptional(),
		birthDate: z.string().refine((value) => isBirthDate(value)),
		/** Last club and year of the last official game. */
		lastTeam: text,
		lastYear: year,
		/** League of the game they last played in; none if it is a former one. */
		lastLeague: text.exactOptional(),
		/** The last season with enough games: the attributes and the level are of it. */
		year,
		/** Leaguepedia name of the league that year. */
		league: text,
		games: z.int().min(1),
		level,
		/** Estimated level this season, without the hidden peak of each career. */
		levelToday: level,
		...pastRating.shape,
		mains: z.array(text).min(1),
	})
	// A season can be played whole before its year starts.
	.refine((row) => row.year <= row.lastYear + 1, {
		message: "The rated season cannot come after the last games",
	});
export type RealFreeAgent = z.output<typeof realFreeAgent>;

export const realFreeAgents = z
	.strictObject({
		provenance: leaguepediaProvenance,
		season: year,
		players: z.array(realFreeAgent),
	})
	.refine(
		({ players }) =>
			new Set(players.map(({ id }) => id.toLowerCase())).size ===
			players.length,
		{ message: "Two free agents share an id" },
	)
	.refine(({ players, season }) => players.every((p) => p.lastYear <= season), {
		message: "Nobody has played after the season",
	});
