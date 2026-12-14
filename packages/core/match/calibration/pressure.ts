import { ROLES, type Role } from "@rift-legends/contracts";
import { min } from "../../math/int";
import { lazy } from "../../test/lazy";
import { MATCH_CONTESTS, matchDuration, playMatch } from "../loop";
import { mentalEdge, type SeriesContext } from "../mental";
import type { MatchSetup } from "../state";
import { playerStats } from "../stats";
import { scenario } from "./scenarios";

/** The player of team `a` whose composure the probes change (K30). */
const PROBED: Role = "mid";

/** Team `a`'s result in one game: whether it won and each role's rating. */
function play(setup: MatchSetup) {
	const { state, events } = playMatch(setup, MATCH_CONTESTS);
	const side = state.context.blue.team === "a" ? "blue" : "red";
	const stats = playerStats(
		events.map((e, i) => ({ ...e, position: i + 1 })),
		{
			blue: { ...state.context.blue, champions: setup.blue.roles },
			red: { ...state.context.red, champions: setup.red.roles },
		},
		state.context.rules,
		matchDuration(events.at(-1)),
	);
	const rating = Object.fromEntries(
		ROLES.map((role) => [
			role,
			stats.find((p) => p.player === state.context[side].players[role])
				?.rating ?? 0,
		]),
	) as Record<Role, number>;
	return { won: state.winner === side, rating };
}

/**
 * The paired setups of one seed (K30, plan 08 #767): with the same seed, team
 * `a` plays once with its mid at `composure` and once at the baseline of the
 * pool (60), in `context` for both teams. Team `a` plays blue on even seeds
 * and red on odd ones.
 */
export function pressureSetups(
	seed: number,
	composure: number,
	context: Pick<SeriesContext, "game" | "decisive" | "stage">,
): [low: MatchSetup, base: MatchSetup] {
	const base = scenario(0, seed, "control");
	const low = {
		...base.match,
		players: base.match.players.map((p) =>
			p.id === `a-${PROBED}`
				? { ...p, attributes: { ...p.attributes, composure } }
				: p,
		),
	};
	const swap = seed % 2 === 1;
	const setup = (match: MatchSetup["match"]): MatchSetup => {
		const blue = swap ? base.red : base.blue;
		const red = swap ? base.blue : base.red;
		// Team a lost the last game and b won it in a game 5; the reverse
		// on half the seeds would only add noise to equal teams.
		const results = (team: string) =>
			team === "a"
				? (["win", "loss", "win", "loss"] as const)
				: (["loss", "win", "loss", "win"] as const);
		const series = (team: string): SeriesContext => ({
			...context,
			results: results(team).slice(0, context.game - 1),
		});
		return {
			...base,
			match,
			blue,
			red,
			mental: {
				blue: mentalEdge(base.draft, match, blue, "blue", series(blue.team)),
				red: mentalEdge(base.draft, match, red, "red", series(red.team)),
			},
		};
	};
	return [setup(low), setup(base.match)];
}

type Context = Pick<SeriesContext, "game" | "decisive" | "stage">;

/** One pair's result: who won and the rating changes of the mid and mates. */
interface Pair {
	readonly low: boolean;
	readonly base: boolean;
	readonly probed: number;
	readonly mates: number;
}

/** The pairs of seeds `from` (included) to `to` (excluded). */
function pairs(from: number, to: number, composure: number, context: Context) {
	const others = ROLES.filter((role) => role !== PROBED);
	return Array.from({ length: to - from }, (_, i): Pair => {
		const [low, base] = pressureSetups(from + i, composure, context).map(
			play,
		) as [ReturnType<typeof play>, ReturnType<typeof play>];
		return {
			low: low.won,
			base: base.won,
			probed: low.rating[PROBED] - base.rating[PROBED],
			mates:
				others.reduce(
					(sum, role) => sum + low.rating[role] - base.rating[role],
					0,
				) / others.length,
		};
	});
}

/** What K30 measures over `played`, in seed order. */
function probesOf(played: readonly Pair[]) {
	const count = played.length;
	const wins = (side: "low" | "base") => played.filter((p) => p[side]).length;
	const mean = (key: "probed" | "mates") =>
		played.reduce((sum, p) => sum + p[key], 0) / count;
	return {
		/** Percentage points team `a` wins less with the low composure. */
		loss: ((wins("base") - wins("low")) / count) * 100,
		/** Mean rating change of the probed player and of his four mates. */
		probed: mean("probed"),
		mates: mean("mates"),
	};
}

/** Paired games of two equal control teams (K30), from `pressureSetups`. */
export function pressureProbes(
	count: number,
	composure: number,
	context: Context,
) {
	return probesOf(pairs(0, count, composure, context));
}

/**
 * The same pairs as `pressureProbes`, played on first use in parts of
 * `partSize` seeds, so that a test of its own plays each part.
 */
export function pressureSample(
	count: number,
	composure: number,
	context: Context,
	partSize: number,
) {
	const parts: { from: number; to: number; pairs: () => Pair[] }[] = [];
	for (let from = 0; from < count; from += partSize) {
		const to = min(count, from + partSize);
		parts.push({
			from,
			to,
			pairs: lazy(() => pairs(from, to, composure, context)),
		});
	}
	return {
		parts,
		probes: lazy(() => probesOf(parts.flatMap((part) => part.pairs()))),
	};
}
