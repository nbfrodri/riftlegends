import type { MatchContent } from "@rift-legends/contracts";
import { awayOf } from "../dead-passive";
import { MATCH_CONTESTS, playMatch } from "../loop";
import { mentalEdge, type SeriesContext } from "../mental";
import { gameSecond } from "../player-state";
import type { MatchSetup } from "../state";
import { partsOf } from "./parts";
import { scenario } from "./scenarios";

const opening: SeriesContext = {
	game: 1,
	decisive: false,
	stage: "regular",
	results: [],
};

/** The minute K31 reads the mid's gold at: the end of the priority (plan 34). */
const MINUTE = 14;

/** Team `a`'s result in one game: whether it won, its mid's gold and first mid lane. */
function play(setup: MatchSetup) {
	const { state, events, snapshots } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const gold =
		snapshots[MINUTE]?.players.find((p) => p.player === "a-mid")?.gold ?? 0;
	const first = events.find((e) => e.kind === "lane" && e.zone === "lane-mid");
	const at = first && gameSecond(first.minute, first.second);
	return {
		won: state.winner === side,
		gold,
		// Who won it and at what chance; its gold reads the pressure.
		first: first ? `${first.side} ${first.chance}` : "",
		// A roam before it (E6) may change it, or one still under way, whose
		// roamer has left his lane (#1916): the mid's pressure moves roams.
		roamedBefore: events.some((e) => {
			const away = awayOf(e);
			return away !== undefined && (at === undefined || away.from <= at);
		}),
	};
}

/** What the higher pressure changes in one pair of games. */
interface Pair {
	/** 1 when only its game is won, -1 when only the other is. */
	readonly win: number;
	readonly gold: number;
	/** Whether the first mid lane contest is the same; none after or during a roam. */
	readonly sameFirst: boolean | undefined;
}

/** The pairs of seeds `from` (included) to `to` (excluded). */
function pairsOf(from: number, to: number, low: number, high: number) {
	return Array.from({ length: to - from }, (_, i): Pair => {
		const seed = from + i;
		const base = scenario(0, seed, "control");
		const pressing = (value: number): MatchContent => ({
			...base.match,
			players: base.match.players.map((p) =>
				p.id === "a-mid"
					? { ...p, attributes: { ...p.attributes, lanePressure: value } }
					: p,
			),
		});
		const swap = seed % 2 === 1;
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		const [lowGame, highGame] = [low, high].map((value) => {
			const match = pressing(value);
			return play({
				...base,
				match,
				blue,
				red,
				mental: {
					blue: mentalEdge(base.draft, match, blue, "blue", opening),
					red: mentalEdge(base.draft, match, red, "red", opening),
				},
			});
		}) as [ReturnType<typeof play>, ReturnType<typeof play>];
		return {
			win: (highGame.won ? 1 : 0) - (lowGame.won ? 1 : 0),
			gold: highGame.gold - lowGame.gold,
			sameFirst:
				lowGame.roamedBefore || highGame.roamedBefore
					? undefined
					: highGame.first === lowGame.first,
		};
	});
}

/** What K31 measures over `pairs`. */
export function lanePressureOf(pairs: readonly Pair[]) {
	const mean = (value: (pair: Pair) => number) =>
		pairs.reduce((sum, pair) => sum + value(pair), 0) / pairs.length;
	return {
		/** Mean gold more team `a`'s mid has at minute 14 with `high`. */
		gold: mean(({ gold }) => gold),
		/** Percentage points more games team `a` wins with `high`. */
		gain: mean(({ win }) => win) * 100,
		/** Pairs with no roam before or during the first mid lane contest in either game. */
		compared: pairs.filter(({ sameFirst }) => sameFirst !== undefined).length,
		/** Of those, pairs whose first mid lane contest had the same winner and chance. */
		sameFirst: pairs.filter(({ sameFirst }) => sameFirst).length,
	};
}

/**
 * Paired games of two equal control teams (K31, plan 34 #907): with the same
 * seed, team `a` plays once with its mid's lane pressure at `low` and once at
 * `high`; team `b`'s mid keeps the pool's 60. Team `a` plays blue on even
 * seeds and red on odd ones.
 */
export const lanePressureProbes = (pairs: number, low = 40, high = 80) =>
	lanePressureOf(pairsOf(0, pairs, low, high));

/** The same pairs, in parts of `size` played on first use. */
export const lanePressureParts = (
	pairs: number,
	size: number,
	low = 40,
	high = 80,
) => partsOf(pairs, size, (from, to) => pairsOf(from, to, low, high));
