import { z } from "zod";
import { honourCompetition, honourFinalist } from "../player-honours.ts";
import { ROLES } from "../roles.ts";
import { leaguepediaProvenance } from "./real-contract-ends.ts";

// Plan 27, R5 (#2220, #2133): `content/real/past-titles.json`, every real title
// since 2011 with who played it, written by `pnpm data:honours`. Only the
// history of a career reads it: it counts for nothing else.

const text = z.string().min(1);

/** Someone by the name they played with: id, name, role and games of the title. */
const winner = z.tuple([text, text, z.enum(ROLES), z.int().positive()]);

/** Best of each role first, and then whoever else played a game. */
const squad = z
	.array(winner)
	.refine(
		(players) => new Set(players.map(([id]) => id)).size === players.length,
		{
			message: "A player is in a squad once",
		},
	);

const finalist = honourFinalist.extend({ squad });

const pastTitle = honourCompetition.extend({
	champion: finalist,
	runnerUp: finalist.exactOptional(),
	/** The id of the best of its final, if it is on record. */
	mvp: text.exactOptional(),
	/** Each club, by its name of that time and its present id, and where it ended; ties share a place. */
	places: z.array(z.tuple([text, text, z.int().positive()])),
});
export type PastTitle = z.output<typeof pastTitle>;

export const realPastTitles = z.strictObject({
	/** Its queries are those of `player-honours.json`, of the same run. */
	provenance: leaguepediaProvenance.omit({ queries: true }),
	/** The season in play, the last one asked for. */
	season: z.int().positive(),
	titles: z.array(pastTitle),
});
export type RealPastTitles = z.output<typeof realPastTitles>;
