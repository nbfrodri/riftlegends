import type { MatchContent } from "@rift-legends/contracts";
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

/** Up to this many players up on the shorter side, a fight is small (plan 34). */
const SMALL = 3;
/** A fight in a jungle quadrant before 20:00 is small too (decision 2, #908). */
const JUNGLE_UNTIL = 20 * 60;

/** Team `a`'s ganks in one game, and how many of its fights were small. */
function ganks(setup: MatchSetup) {
	const { state, events } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const played = events.filter((e) => e.kind === "gank");
	const fights = events.filter((e) => e.kind === "fight");
	const up = (down: readonly unknown[] | undefined) => 5 - (down?.length ?? 0);
	const small = fights.filter((e) => {
		const blue = up(e.down?.blue);
		const red = up(e.down?.red);
		const jungle =
			e.zone.startsWith("jungle-") &&
			gameSecond(e.minute, e.second) < JUNGLE_UNTIL;
		return (blue < red ? blue : red) <= SMALL || jungle;
	});
	return {
		played: played.length,
		won: played.filter((e) => e.side === side).length,
		fights: fights.length,
		small: small.length,
	};
}

/** Team `a`'s two games of one seed, by its jungler's skirmishing. */
type Pair = Readonly<Record<"low" | "high", ReturnType<typeof ganks>>>;

/** The pairs of seeds `from` (included) to `to` (excluded). */
function pairsOf(from: number, to: number, low: number, high: number) {
	return Array.from({ length: to - from }, (_, i): Pair => {
		const seed = from + i;
		const base = scenario(0, seed, "control");
		const swap = seed % 2 === 1;
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		const game = (value: number) => {
			const match: MatchContent = {
				...base.match,
				players: base.match.players.map((p) =>
					p.id === "a-jungle"
						? { ...p, attributes: { ...p.attributes, skirmishing: value } }
						: p,
				),
			};
			return ganks({
				...base,
				match,
				blue,
				red,
				mental: {
					blue: mentalEdge(base.draft, match, blue, "blue", opening),
					red: mentalEdge(base.draft, match, red, "red", opening),
				},
			});
		};
		return { low: game(low), high: game(high) };
	});
}

/** What K33 measures over `pairs`. */
export function skirmishingOf(pairs: readonly Pair[]) {
	const total = (
		games: readonly ReturnType<typeof ganks>[],
		key: keyof ReturnType<typeof ganks>,
	) => games.reduce((sum, game) => sum + game[key], 0);
	const percent = (part: number, whole: number) =>
		whole === 0 ? 0 : (part / whole) * 100;
	const won = (value: keyof Pair) => {
		const games = pairs.map((pair) => pair[value]);
		return percent(total(games, "won"), total(games, "played"));
	};
	const all = pairs.flatMap(({ low, high }) => [low, high]);
	return {
		/** Percentage points more ganks team `a` wins with `high`. */
		gain: won("high") - won("low"),
		/** Percent of the fights of both games that are small: 3 or fewer up on a side, or in the jungle before 20:00. */
		small: percent(total(all, "small"), total(all, "fights")),
	};
}

/**
 * Paired games of two equal control teams (K33, plan 34 #908): with the same
 * seed, team `a` plays once with its jungler's skirmishing at `low` and once
 * at `high`; team `b`'s jungler keeps the pool's 60. Team `a` plays blue on
 * even seeds and red on odd ones.
 */
export const skirmishingProbes = (pairs: number, low = 40, high = 80) =>
	skirmishingOf(pairsOf(0, pairs, low, high));

/** The same pairs, in parts of `size` played on first use. */
export const skirmishingParts = (
	pairs: number,
	size: number,
	low = 40,
	high = 80,
) => partsOf(pairs, size, (from, to) => pairsOf(from, to, low, high));
