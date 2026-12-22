import { type AiContent, ROLES, type Role } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { clamp, min, roundHalfEven } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";
import {
	type ByRole,
	byRole,
	type MetaState,
	tierCountsIn,
	tiersByRole,
} from "./power";
import type { StyleBias } from "./region-style";
import { tierSteps } from "./tier-steps";
import type { Tier } from "./tiers";

// How each team reads the meta (plan 18, layer 3): the true power it has seen
// so far, plus its region's bias, plus its staff's error, all in tier steps.
// It is worked out every time it is asked for and never saved.

type Champions = AiContent["champions"];

/** Largest regional bias: one tier (plan 18, decision 1). */
const REGION_CAP = SCALE;
/** Error of the worst staff, one tier, and what each analysis point removes. */
const WORST_ERROR = SCALE;
const ERROR_PER_POINT = 75;
/** Progress the patch notes give to everyone. */
const NOTES_PROGRESS = 3000;
/** Progress of an official game with analysis 0, and per analysis point. */
const GAME_PROGRESS = 500;
const GAME_PROGRESS_PER_POINT = 10;

/** Who reads the meta, and with what. */
export interface MetaReader {
	readonly careerSeed: number;
	readonly team: string;
	/** The style of the team's region (`regionStyleFor`). */
	readonly style: Pick<StyleBias, "champions">;
	/** 0 to 100 (`metaAnalysis`). */
	readonly analysis: number;
	/** Official games played in the patch, in fixed point: scrims will count less. */
	readonly practice: number;
}

/** The patch to read and the one before, which a career's first one lacks. */
export interface PatchPair {
	readonly current: MetaState;
	readonly previous?: MetaState | undefined;
	/**
	 * The last patch that moved the true power of each champion in each role;
	 * one it leaves out has not changed since the career started. A tier that
	 * moves by quota alone is not a change.
	 */
	readonly lastChange?: ByRole<number> | undefined;
}

/** How a team reads a champion in a role, in tier steps (10,000 = one tier). */
interface ChampionReading {
	/** The true power, as far as the team has followed the patch. */
	readonly seen: number;
	readonly bias: number;
	readonly error: number;
	/** The sum of the three. */
	readonly steps: number;
}

/**
 * A team's reading with its breakdown. It gives the true power away, so no
 * view may carry it: a screen gets `readTiers` (M23).
 */
export interface MetaReading {
	/** How far the team has followed the patch, up to 10,000. */
	readonly progress: number;
	/** The largest error its staff can make, either way. */
	readonly amplitude: number;
	readonly champions: ByRole<ChampionReading>;
}

/** How far a team has followed a patch: the notes, then its practice (M20). */
export function readingProgress(analysis: number, practice: number): number {
	const pace = GAME_PROGRESS + GAME_PROGRESS_PER_POINT * analysis;
	return min(SCALE, NOTES_PROGRESS + roundHalfEven(practice * pace, SCALE));
}

/**
 * The team's error with a champion in a role, drawn when a patch changes it
 * and kept until the next one that does (M21). The small words go first: one
 * near the end of the seed would tie the draws of a champion's roles.
 */
function errorOf(
	{ careerSeed, team }: MetaReader,
	champion: string,
	role: Role,
	changedIn: number,
	amplitude: number,
): number {
	const teamId = idWords(team);
	const championId = idWords(champion);
	const seed = deriveSeed(
		careerSeed,
		SCOPES.metaReading,
		ROLES.indexOf(role),
		changedIn,
		teamId.length,
		...teamId,
		championId.length,
		...championId,
	);
	return roundHalfEven(int(createRng(seed), -SCALE, SCALE) * amplitude, SCALE);
}

/** The reading of the meta of one team (M18). */
export function metaReading(
	reader: MetaReader,
	{ current, previous, lastChange }: PatchPair,
	champions: Champions,
): MetaReading {
	const amplitude = WORST_ERROR - ERROR_PER_POINT * reader.analysis;
	const progress = previous
		? readingProgress(reader.analysis, reader.practice)
		: SCALE;
	const readRole = (role: Role) => {
		const counts = tierCountsIn(champions, role);
		const after = tierSteps(current.power[role], counts);
		const before = previous && tierSteps(previous.power[role], counts);
		const changes = lastChange?.[role];
		const biases = new Map(
			reader.style.champions
				.filter((entry) => entry.role === role)
				.map(({ champion, bias }) => [champion, bias]),
		);
		return new Map(
			[...after].map(([id, to]) => {
				const from = before?.get(id) ?? to;
				const seen = from + roundHalfEven((to - from) * progress, SCALE);
				const bias = clamp(biases.get(id) ?? 0, -REGION_CAP, REGION_CAP);
				const error = errorOf(
					reader,
					id,
					role,
					changes?.get(id) ?? 0,
					amplitude,
				);
				return [id, { seen, bias, error, steps: seen + bias + error }];
			}),
		);
	};
	return { progress, amplitude, champions: byRole(readRole) };
}

/** The tier list a team believes in: its reading in the content's slots. */
export const readTiers = (
	{ champions: read }: MetaReading,
	champions: Champions,
): ByRole<Tier> =>
	tiersByRole(
		byRole(
			(role) => new Map([...read[role]].map(([id, { steps }]) => [id, steps])),
		),
		champions,
	);
