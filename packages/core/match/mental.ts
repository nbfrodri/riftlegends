import {
	type AiContent,
	type MatchContent,
	MENTAL_CAUSES,
	type MentalCause,
	type PlayerAttribute,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { indexContent } from "../ai/content-index";
import { type Fixed, max, min, mul, SCALE } from "../math";
import type { MatchCause, MatchCauseKey } from "./cause-keys";
import type { Contest, Lineup, Scored } from "./profile";

// Mental and series layer of plan 08 (F6-F12 and focus). Pure and without
// RNG: the loop adds these points to its contests and uses `variance` to
// widen or narrow its rolls. Composure, experience, resilience and focus
// count per player, by the weight of his role among the living (#767).

/** How big the stage of the series is; experience softens its pressure. */
export type SeriesStage = "regular" | "playoffs" | "final" | "international";

/** How big the stage of the series is; experience softens its pressure. */
export type SeriesStage = "regular" | "playoffs" | "final" | "international";

export interface SeriesContext {
	/** 1-based. */
	readonly game: number;
	/** Last possible game of the series, or an elimination. */
	readonly decisive: boolean;
	readonly stage: SeriesStage;
	/** This team's earlier results in the series, the latest last. */
	readonly results: readonly ("win" | "loss")[];
	/** After a loss: the contest where the rival gained the most. */
	readonly rivalEdge?: Contest;
}

/** A per-player cause that counts in this game (#767). */
interface MentalTerm {
	readonly key: MentalCause;
	/** Points per point of the living's weighted value above `centre`. */
	readonly share: number;
	readonly centre: number;
}

/** The per-player mental of a team in a game: what counts and each role's values. */
export interface PlayerMental {
	readonly terms: readonly MentalTerm[];
	/** Composure after the weak-link curve; the rest as they are. */
	readonly values: Readonly<
		Record<Role, Readonly<Record<MentalCause, number>>>
	>;
}

export interface MentalEdge {
	/** The team's part: side and confidence; adds to every contest. */
	readonly general: Scored;
	/** Shotcalling and adaptation, only where they apply. */
	readonly byContest: Partial<Record<Contest, Scored>>;
	/** Performance variance of the team, per 10,000 (10,000 is normal). */
	readonly variance: number;
	/** Absent when no per-player cause counts in this game. */
	readonly players?: PlayerMental;
}

// Balance constants (plan 08 calibration tunes them). Percent weights apply
// to how far a team average is above 50; the other points are fixed point.
const PERCENT = (SCALE / 100) as Fixed;
/**
 * Triple the old 20 %: once composure counts per player, one mid's 30 against
 * 60 cost his team 0.5 pp in a decisive game at 20 % and 1.5 pp at 60 % (K30,
 * decision 2 of #762).
 */
const COMPOSURE_PERCENT = 60;
const FOCUS_PERCENT = 20;
const SHOTCALLING_PERCENT = 30;
const ADAPTATION_PERCENT = 30;
/** Points for winning the previous game. */
const WIN_CONFIDENCE = 8_000;
/** Points lost after two defeats in a row, before resilience softens them. */
const SLUMP = 30_000;
/** Composure from which the weak-link curve stops counting twice (decision 3 of #762). */
const WEAK_LINK = 50;
/** Pressure points by stage; experience softens them. */
const PRESSURE = {
	regular: 0,
	playoffs: 20_000,
	final: 40_000,
	international: 40_000,
} as const;
/** From this game on, focus counts. */
const FOCUS_FROM_GAME = 4;
/** Variance change per point of average consistency below 50. */
const VARIANCE_PER_POINT = 100;
const VARIANCE_MIN = 5_000;
const VARIANCE_MAX = 20_000;

const cause = (key: MatchCauseKey, points: number): MatchCause => ({
	key,
	points,
});
const scored = (causes: MatchCause[]): Scored => ({
	total: causes.reduce((t, c) => t + c.points, 0),
	causes,
});
/** Average of five values above 50, in fixed point (exact). */
const centred = (sum: number) => ((sum - 250) * (SCALE / 5)) as Fixed;
const percent = (value: Fixed, weight: number) =>
	mul(value, (weight * PERCENT) as Fixed);

/** Mental edge of a team in a game of a series, with its causes. */
export function mentalEdge(
	draft: AiContent,
	match: MatchContent,
	lineup: Lineup,
	side: Side,
	context: SeriesContext,
): MentalEdge {
	const roster = indexContent(draft).rosters.get(lineup.team);
	const players = ROLES.map((role) => {
		const id = roster?.get(role)?.id;
		const rated = match.players.find((p) => p.id === id);
		if (!rated) throw new Error(`No match data for ${lineup.team} in ${role}`);
		return rated;
	});
	const team = match.teams.find((t) => t.id === lineup.team);
	if (!team) throw new Error(`No match data for team ${lineup.team}`);

	const total = (key: PlayerAttribute) =>
		players.reduce((sum, p) => sum + p.attributes[key], 0);
	const last = context.results.at(-1);
	const slump = context.results.slice(-2).join() === "loss,loss";
	const pressured = context.decisive || context.stage !== "regular";

	const general = scored([
		cause("side", side === "blue" ? match.rules.blueSide : 0),
		cause("momentum", last === "win" ? WIN_CONFIDENCE : 0),
	]);
	const terms = [
		pressured && term("composure", COMPOSURE_PERCENT * PERCENT, 50),
		context.stage !== "regular" &&
			term("experience", PRESSURE[context.stage] / 100, 100),
		slump && term("resilience", SLUMP / 100, 100),
		context.game >= FOCUS_FROM_GAME &&
			term("focus", FOCUS_PERCENT * PERCENT, 50),
	].filter((t): t is MentalTerm => t !== false);

	const byContest: Partial<Record<Contest, Scored>> = {};
	const leader = players.find((p) => p.leader);
	if (leader) {
		const points = percent(
			centred(leader.attributes.shotcalling * 5),
			SHOTCALLING_PERCENT,
		);
		byContest.objective = scored([cause("shotcalling", points)]);
		byContest.fight = scored([cause("shotcalling", points)]);
	}
	if (context.rivalEdge && last === "loss") {
		const adaptation = percent(
			centred(team.adaptation * 5),
			ADAPTATION_PERCENT,
		);
		const known = byContest[context.rivalEdge];
		byContest[context.rivalEdge] = scored([
			...(known?.causes ?? []),
			cause("adaptation", adaptation),
		]);
	}

	const variance = min(
		VARIANCE_MAX,
		max(
			VARIANCE_MIN,
			SCALE + (250 - total("consistency")) * (VARIANCE_PER_POINT / 5),
		),
	);
	return {
		general,
		byContest,
		variance,
		...(terms.length > 0
			? { players: { terms, values: valuesOf(players) } }
			: {}),
	};
}

const term = (key: MentalCause, share: number, centre: number): MentalTerm => ({
	key,
	share,
	centre,
});

/** Below 50, what composure lacks counts twice, and it never goes below 0. */
const weakLink = (value: number) =>
	value >= WEAK_LINK ? value : max(0, 2 * value - WEAK_LINK);

function valuesOf(
	players: readonly MatchContent["players"][number][],
): PlayerMental["values"] {
	return Object.fromEntries(
		ROLES.map((role, i) => {
			const attributes = players[i]?.attributes;
			if (!attributes) throw new Error(`No match data in ${role}`);
			const values = Object.fromEntries(
				MENTAL_CAUSES.map((key) => [key, attributes[key]]),
			) as Record<MentalCause, number>;
			values.composure = weakLink(values.composure);
			return [role, values];
		}),
	) as PlayerMental["values"];
}
