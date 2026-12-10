import type { Role } from "@rift-legends/contracts";
import { ROLES } from "@rift-legends/contracts/roles";
import { SCALE } from "../../math";
import { clamp, roundHalfEven } from "../../math/int";
import type { Contest, Phase } from "../profile";
import {
	detectIdentities,
	type IdentityChampion,
	type IdentityId,
} from "./identities";

/** What the crossing reads of a team (plan 08, #351). */
export interface CrossingSide {
	readonly primary: IdentityId | null;
	readonly secondary: IdentityId | null;
	/** Five picks: only then does the composition count as coherent. */
	readonly complete: boolean;
	/** Champions with `peel`, `disengage` or `enchanter`. */
	readonly protectors: number;
	/** Top and mid can both hold a side lane (`duel` or `splitpush`). */
	readonly sideLanes: boolean;
	/** Five known kits and none with `vision`. */
	readonly blind: boolean;
}

export const CROSSING_ROWS = [
	"collapseVsSiege",
	"siegeVsBackline",
	"backlineVsCollapse",
	"backlineVsDive",
	"diveVsSiege",
	"sidelanesVsGroup",
	"ambushVsSidelanes",
	"ambushVsBlind",
	"tempoVsScaling",
	"scalingVsTempo",
] as const;
export type CrossingRow = (typeof CROSSING_ROWS)[number];

interface Row {
	readonly row: CrossingRow;
	readonly identity: IdentityId;
	/** The rival identities it beats; `any` includes none. */
	readonly rivals: readonly IdentityId[] | "any";
	readonly contests: readonly Contest[];
	readonly phases: readonly Phase[];
	/** Points of the row for `own` against `rival`; 0 leaves the pair neutral. */
	readonly points: (own: CrossingSide, rival: CrossingSide) => number;
}

const ALL_PHASES = ["early", "mid", "late"] as const;
const FROM_MID = ["mid", "late"] as const;
/** 4.5 points: the cap of the crossing (plan 08). */
const MAX_CROSSING = 45_000;
/** 2.5 points for a complete team with a plan (plan 08). */
const COHERENCE = 25_000;

/**
 * The crossing table of plan 08 (Ampliación 23-11). Order matters: the first
 * row that meets a pair decides it, so pick over split keeps its 3 points
 * where pick over a blind team would also apply.
 */
const ROWS: readonly Row[] = [
	{
		row: "collapseVsSiege",
		identity: "collapse",
		rivals: ["siege"],
		contests: ["fight", "objective"],
		phases: ALL_PHASES,
		points: () => 45_000,
	},
	{
		row: "siegeVsBackline",
		identity: "siege",
		rivals: ["backline"],
		contests: ["objective", "siege"],
		phases: ALL_PHASES,
		points: () => 30_000,
	},
	{
		row: "backlineVsCollapse",
		identity: "backline",
		rivals: ["collapse"],
		contests: ["fight", "objective"],
		phases: ALL_PHASES,
		// 1.5: the pro ceiling of +1.7 pp (plan 41, D3).
		points: () => 15_000,
	},
	{
		row: "backlineVsDive",
		identity: "backline",
		rivals: ["dive"],
		contests: ["fight"],
		phases: ALL_PHASES,
		points: (own) => (own.protectors >= 2 ? 40_000 : 20_000),
	},
	{
		row: "diveVsSiege",
		identity: "dive",
		rivals: ["siege"],
		contests: ["fight"],
		phases: ALL_PHASES,
		points: () => 30_000,
	},
	{
		row: "sidelanesVsGroup",
		identity: "sidelanes",
		rivals: ["collapse", "backline", "siege"],
		contests: ["siege"],
		phases: ALL_PHASES,
		points: (_, rival) => (rival.sideLanes ? 0 : 30_000),
	},
	{
		row: "ambushVsSidelanes",
		identity: "ambush",
		rivals: ["sidelanes"],
		contests: ["fight", "objective"],
		phases: FROM_MID,
		points: () => 30_000,
	},
	{
		row: "ambushVsBlind",
		identity: "ambush",
		rivals: "any",
		contests: ["objective"],
		phases: FROM_MID,
		points: (_, rival) => (rival.blind ? 20_000 : 0),
	},
	{
		row: "tempoVsScaling",
		identity: "earlyTempo",
		rivals: ["lateScaling"],
		contests: ["objective", "siege"],
		phases: ["early"],
		points: () => 40_000,
	},
	{
		row: "scalingVsTempo",
		identity: "lateScaling",
		rivals: ["earlyTempo"],
		contests: ["objective", "siege"],
		phases: ["late"],
		points: () => 40_000,
	},
];

/** A lone primary weighs 100 %; with a secondary, 75 % and 25 %. No plan: none. */
function weights(side: CrossingSide): [IdentityId, number][] {
	if (side.primary === null) return [];
	if (side.secondary === null) return [[side.primary, SCALE]];
	return [
		[side.primary, 7500],
		[side.secondary, 2500],
	];
}

/** One row that applies, with the share of both identities per 10,000. */
interface Crossing {
	readonly row: CrossingRow;
	readonly identity: IdentityId;
	readonly rival: IdentityId | null;
	readonly weight: number;
	readonly points: number;
}

function sideOf(
	own: CrossingSide,
	rival: CrossingSide,
	contest: Contest,
	phase: Phase,
	without: readonly CrossingRow[],
) {
	// A rival without a plan still faces pick over a blind team.
	const theirs: [IdentityId | null, number][] =
		rival.primary === null ? [[null, SCALE]] : weights(rival);
	const crossings: Crossing[] = [];
	let sum = 0;
	for (const [identity, ownWeight] of weights(own)) {
		for (const [against, rivalWeight] of theirs) {
			const match = ROWS.find(
				(r) =>
					r.identity === identity &&
					(r.rivals === "any" ||
						(against !== null && r.rivals.includes(against))) &&
					r.contests.includes(contest) &&
					r.phases.includes(phase) &&
					r.points(own, rival) > 0,
			);
			if (!match) continue;
			const weight = (ownWeight * rivalWeight) / SCALE;
			const points = without.includes(match.row) ? 0 : match.points(own, rival);
			crossings.push({
				row: match.row,
				identity,
				rival: against,
				weight,
				points,
			});
			sum += weight * points;
		}
	}
	return { crossings, points: roundHalfEven(sum, SCALE) };
}

/**
 * The identity crossing (`compIdentity`, plan 08, C7 and C8): each identity
 * of a team, weighted by its share, against each of the rival's, in the
 * contests and phases of its row. `points` is blue's edge, red's crossings
 * subtracted, at most 4.5 points each way. `without` puts one row or several
 * at zero (K9 and K59 compare a game with and without them).
 */
export function compIdentity(
	blue: CrossingSide,
	red: CrossingSide,
	contest: Contest,
	phase: Phase,
	without?: CrossingRow | readonly CrossingRow[],
) {
	const zeroed = without === undefined ? [] : [without].flat();
	const ours = sideOf(blue, red, contest, phase, zeroed);
	const theirs = sideOf(red, blue, contest, phase, zeroed);
	return {
		points: clamp(ours.points - theirs.points, -MAX_CROSSING, MAX_CROSSING),
		blue: ours,
		red: theirs,
	};
}

const coherent = (side: CrossingSide) =>
	side.complete && side.primary !== null ? COHERENCE : 0;

/**
 * Coherence (`compCoherence`, plan 08): a complete team with a primary
 * identity adds 2.5 points in fights, objectives and sieges. `points` is
 * blue's edge: neutral when both or neither have one.
 */
export function compCoherence(blue: CrossingSide, red: CrossingSide) {
	const ours = coherent(blue);
	const theirs = coherent(red);
	return { points: ours - theirs, blue: ours, red: theirs };
}

const has = (champion: IdentityChampion, ...traits: string[]) =>
	traits.some(
		(t) =>
			(champion.archetypes as readonly string[]).includes(t) ||
			champion.kit?.includes(t) === true,
	);

/** What the crossing reads of a team's champion in each role. */
export function crossingSide(
	team: Readonly<Record<Role, IdentityChampion>>,
): CrossingSide {
	const champions = ROLES.map((role) => team[role]);
	const { primary, secondary, complete } = detectIdentities(
		ROLES.map((role) => ({ champion: team[role], role })),
	);
	return {
		primary,
		secondary,
		complete,
		protectors: champions.filter((c) =>
			has(c, "peel", "disengage", "enchanter"),
		).length,
		sideLanes:
			has(team.top, "splitpush", "duel") && has(team.mid, "splitpush", "duel"),
		blind: champions.every(
			(c) => c.kit !== undefined && !c.kit.includes("vision"),
		),
	};
}
