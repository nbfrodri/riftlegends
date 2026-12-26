import {
	PLAYER_MOVE_FACTS,
	type SeriesSummary,
	type StaffPost,
} from "@rift-legends/contracts";
import { stageOrder } from "../competition/calendar-windows";
import { type StageGraph, stageKey } from "../competition/stage-model";
import { max } from "../math/int";
import type { Fact } from "../server/dispatcher";

type Entry = {
	readonly year: number;
	readonly competition: string;
	readonly team: string;
};
export interface Honour extends Entry {
	readonly position: number;
	readonly mvp: SeriesSummary["mvp"];
}
/**
 * Every split won is a title of its own (plan 27, D5; #1722). An honour is
 * only that of the last split: it is the one the economy counts.
 */
export interface Title extends Honour {
	/** Empty in a competition without splits. */
	readonly split: string;
	/** The one that decided it, and the day of its last series. */
	readonly stage: string;
	readonly day: number;
	/** Of its final, the winner's games first; `null` if a table decided. */
	readonly runnerUp: string | null;
	readonly score: readonly [number, number] | null;
}
export interface Placing extends Entry {
	/** Of the fact that ended the stage: who managed the team then (#1762). */
	readonly position: number;
	readonly stage: string;
	readonly rank: number;
}
export type Roster = Entry & {
	readonly player: string;
	readonly role: string;
	games: number;
	wins: number;
	best: number;
};
/** What a player did in one split; `split` as in `Title`. */
export type SplitRoster = Roster & {
	readonly split: string;
	rating: number;
	kills: number;
	deaths: number;
	assists: number;
};

export const MOVE_FACTS = [
	...PLAYER_MOVE_FACTS,
	"staff.signed",
	"staff.assigned",
	"staff.promoted",
	// Of the staff only: it moves nobody, but starts a new contract (#1941).
	"contract.renewed",
] as const;
export interface Move {
	readonly position: number;
	readonly year: number;
	readonly day: number;
	readonly person: string | null;
	readonly kind: "staff" | "player";
	readonly from: string | null;
	readonly to: string | null;
	readonly post: StaffPost | null;
	/** The resulting head coach also captures a swap or a vacated post. */
	readonly coach?: string | null | undefined;
}

/** Staff assignments may replace the head coach even when targeting another post. */
function staffChange(fact: Fact) {
	const { team, person, after } = fact as unknown as {
		team: string;
		person: string | null;
		after?: { headCoach?: string };
	};
	const post: StaffPost =
		fact.type === "staff.promoted"
			? { role: "headCoach" }
			: (fact.post as StaffPost);
	const coach = after
		? (after.headCoach ?? null)
		: post.role === "headCoach"
			? person
			: undefined;

	return { person, team, post, coach };
}

/** The head coach of the user's club: its AI's before the user's first change, and now. */
export interface CoachPost {
	readonly ai: string | null;
	readonly now: string | null;
}

/** `post`, of the user's `team`, after an assignment there or in another club. */
export function assignedCoach(
	post: CoachPost | null | undefined,
	fact: Fact,
	team: string,
) {
	if (post === null || fact.team !== team) return post;
	const { before } = fact as unknown as { before?: { headCoach?: string } };
	const ai = post ? post.ai : (before?.headCoach ?? null);
	const { coach } = staffChange(fact);
	return { ai, now: coach === undefined ? (post?.now ?? ai) : coach };
}

/** Leaving `team` gives its posts back to its AI, as `leaveStaff` does (plan 29, §3). */
export function returnedCoach(
	post: CoachPost | null | undefined,
	team: string,
	when: Pick<Move, "position" | "year" | "day">,
): Move[] {
	if (!post || post.ai === post.now) return [];
	return [
		{
			...when,
			person: post.ai,
			kind: "staff",
			from: team,
			to: team,
			post: { role: "headCoach" },
			coach: post.ai,
		},
	];
}

/** The coaches of the user's club once `moves` take one of them away. */
export function remainingCoach(
	post: CoachPost | null | undefined,
	team: string,
	moves: readonly Move[],
): CoachPost | null | undefined {
	const stays = (coach: string | null) =>
		moves.some((move) => leaves(move, team, coach)) ? null : coach;
	return post && { ai: stays(post.ai), now: stays(post.now) };
}

/** Whether `move` takes `person` of the staff out of `team`. */
const leaves = (
	{ kind, person: who, from, to }: Move,
	team: string,
	person: string | null,
) => kind === "staff" && from === team && to !== team && who === person;

export function movements(fact: Fact, year: number, day: number): Move[] {
	const { position, type } = fact;
	const when = {
		position,
		year,
		day: typeof fact.day === "number" ? fact.day : day,
	};
	if (type === "staff.assigned" || type === "staff.promoted") {
		const { person, team, post, coach } = staffChange(fact);
		return [
			{
				...when,
				person,
				kind: "staff",
				from: team,
				to: team,
				post,
				coach,
			},
		];
	}
	if (type === "contract.renewed") {
		if (typeof fact.staff !== "string") return [];
		const team = String(fact.team);
		const { staff: person } = fact;
		return [
			{ ...when, person, kind: "staff", from: team, to: team, post: null },
		];
	}
	if (type === "players.retired") {
		// Plan 16 H2 emits one list per season, even if nobody retired.
		const retired = fact.players as { player: string }[];
		return retired.map(({ player }) => ({
			...when,
			person: player,
			kind: "player",
			from: null,
			to: null,
			post: null,
		}));
	}
	if (!MOVE_FACTS.some((move) => move === type)) return [];
	const { player, person, staff, from, team, to, post } = fact as unknown as {
		player?: string;
		person?: string;
		staff?: string;
		from?: string | null;
		team?: string;
		to?: string | null;
		post?: StaffPost;
	};
	const member = person ?? staff;
	return [
		{
			...when,
			person: member ?? player ?? null,
			kind: member === undefined ? "player" : "staff",
			from: from ?? team ?? null,
			to: to ?? null,
			post: post ?? null,
		},
	];
}

function movePlayer(players: Set<string>, team: string, move: Move) {
	if (!move.person) return;
	if (move.from === team || move.to === null) players.delete(move.person);
	if (move.to === team) players.add(move.person);
}

/** The head coach of `team`, who was `coach`, after `move`. */
export function coachAfter(coach: string | null, team: string, move: Move) {
	if (move.kind !== "staff") return coach;
	if (move.to === team && move.coach !== undefined) return move.coach;
	return leaves(move, team, coach) ? null : coach;
}

/** Replay from the club's initial squad, across seasons up to the final. */
export function championRoster(
	honour: Honour,
	initial: { players: readonly string[]; coach: string | null },
	{ moves, rosters }: { moves: readonly Move[]; rosters: readonly Roster[] },
) {
	const players = new Set(initial.players);
	let coach = initial.coach;
	for (const move of moves) {
		if (move.position >= honour.position) continue;
		if (move.kind === "staff") coach = coachAfter(coach, honour.team, move);
		else movePlayer(players, honour.team, move);
	}
	const winners = titleWinners(honour, rosters);
	const substitutes = [...players].filter((p) => !winners.has(p));
	return {
		coach,
		winners: [...winners].sort(),
		substitutes: substitutes.sort(),
	};
}

function titleWinners(honour: Honour, rosters: readonly Roster[]) {
	return new Set(
		rosters
			.filter(
				(r) =>
					r.year === honour.year &&
					r.competition === honour.competition &&
					r.team === honour.team &&
					r.games > 0,
			)
			.map((r) => r.player),
	);
}

/** Use the calendar's order, including consecutive league splits whose
 * entrants do not depend on the previous split. Within a competition all
 * dependencies point to earlier nodes (stage-graph.ts, collectEdges). */
function depths(graph: StageGraph, competition: string) {
	const levels = new Map<string, number>();
	for (const { key, node, after } of stageOrder(graph)) {
		if (node.ref.competition !== competition) continue;
		let level = 1;
		for (const parent of after)
			level = max(level, 1 + (levels.get(parent) ?? 0));
		levels.set(key, level);
	}
	return levels;
}

/** Keep each team's furthest finish, then group equal finishes into ranges. */
export function finalPlacings(
	graph: StageGraph,
	rows: readonly Placing[],
	year: number,
	competition: string,
) {
	const depth = depths(graph, competition);
	const ordered = rows
		.filter((r) => r.year === year && r.competition === competition)
		.map((r) => ({ ...r, depth: depth.get(stageKey(r)) ?? 0 }))
		.sort(
			(a, b) =>
				b.depth - a.depth ||
				a.rank - b.rank ||
				(a.team < b.team ? -1 : a.team > b.team ? 1 : 0),
		);
	const seen = new Set<string>();
	const teams = ordered.filter(({ team }) => {
		if (seen.has(team)) return false;
		seen.add(team);
		return true;
	});
	const result: { team: string; from: number; to: number }[] = [];
	for (let i = 0; i < teams.length; ) {
		const first = teams[i];
		let end = i + 1;
		while (
			end < teams.length &&
			teams[end]?.depth === first?.depth &&
			teams[end]?.rank === first?.rank
		)
			end++;
		for (const { team } of teams.slice(i, end))
			result.push({ team, from: i + 1, to: end });
		i = end;
	}
	return result;
}
