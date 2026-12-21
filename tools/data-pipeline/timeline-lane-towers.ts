import type { RealProInnerTowers } from "@rift-legends/contracts/real-pro-inner-towers";
import type { RealProTowers } from "@rift-legends/contracts/real-pro-towers";
import {
	conversionWindow,
	fightsOf,
	fightWinner,
	hasReach,
	other,
	playersUp,
	teamOf,
} from "./timeline-stats.ts";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// The pros' lane towers (#1478): how often an outer and an inner tower fall
// per second they stand exposed, by 5-minute span from 15:00. An outer tower
// is exposed from the start; an inner one, once its lane's outer is down.

type Spans = RealProTowers["laneTowers"]["outer"];

/** Where the spans start: 15:00, 20:00, 25:00, 30:00 and 35:00, the last one open. */
const spanStarts = [15, 20, 25, 30, 35].map((minute) => minute * 60);
/** Where the towers count by reach from: 20:00, the second span (#1848). */
const reachFrom = 20 * 60;
const lanes: readonly Lane[] = ["top", "mid", "bot"];
const teams: readonly Team[] = [100, 200];
const outerTier = 1;
const innerTier = 2;

const emptySpans = (): [number, number][] => spanStarts.map(() => [0, 0]);

/** Adds a tower exposed from `from` to `to` that fell at `to` if `fell`. */
function expose(
	spans: [number, number][],
	from: number,
	to: number,
	fell: boolean,
) {
	spanStarts.forEach((start, index) => {
		const end = spanStarts[index + 1] ?? Number.POSITIVE_INFINITY;
		const row = spans[index] as [number, number];
		const seconds = Math.min(to, end) - Math.max(from, start);
		if (seconds > 0) row[1] += seconds;
		if (fell && to >= start && to < end) row[0]++;
	});
}

/** The seconds `owner`'s outer and inner towers of each lane stood exposed from, and those they fell at. */
function exposures(game: GameDigest, owner: Team) {
	const fall = (lane: Lane, tier: number) =>
		game.turrets.find(
			([, team, where, level]) =>
				team === owner && where === lane && level === tier,
		)?.[0];
	return lanes.flatMap((lane) => {
		const outerFall = fall(lane, outerTier);
		const outer = { kind: "outer", from: 0, fall: outerFall } as const;
		if (outerFall === undefined) return [outer];
		const from = outerFall;
		return [
			outer,
			{ kind: "inner", from, fall: fall(lane, innerTier) } as const,
		];
	});
}

/** The outer and inner towers' falls and exposed seconds by span (#1478). */
export function laneTowers(
	games: readonly GameDigest[],
): RealProTowers["laneTowers"] {
	const spans = { outer: emptySpans(), inner: emptySpans() };
	for (const game of games)
		for (const team of teams)
			for (const { kind, from, fall } of exposures(game, team))
				expose(spans[kind], from, fall ?? game.end, fall !== undefined);
	return { outer: spans.outer as Spans, inner: spans.inner as Spans };
}

/** The stretches of the game from 20:00 in which `taker` has the reach of a push and those in which it lacks it, each up to the second it ends at. */
function stretches(game: GameDigest, taker: Team) {
	const up = playersUp(game);
	const found: { reach: boolean; from: number; to: number }[] = [];
	for (let second = reachFrom; second <= game.end; second++) {
		const reach = hasReach(game, up, taker, second);
		const last = found.at(-1);
		if (last?.reach === reach) last.to = second + 1;
		else found.push({ reach, from: second, to: second + 1 });
	}
	return found;
}

/** The seconds and the fall of every team's lane towers of `kind` in the stretches with or without `reach`, from 20:00 by span. */
function exposedWhile(
	games: readonly GameDigest[],
	kind: "outer" | "inner",
	reach: boolean,
) {
	const spans = emptySpans();
	const add = (game: GameDigest, owner: Team) => {
		const parts = stretches(game, other(owner)).filter(
			(part) => part.reach === reach,
		);
		const exposed = exposures(game, owner).filter((e) => e.kind === kind);
		for (const { from, fall = Number.POSITIVE_INFINITY } of exposed)
			for (const part of parts)
				expose(
					spans,
					Math.max(from, part.from),
					Math.min(fall, game.end, part.to),
					part.from <= fall && fall < part.to,
				);
	};
	for (const game of games) for (const owner of teams) add(game, owner);
	return spans.slice(1);
}

/**
 * The inner towers' falls and exposed seconds by span from 20:00 with the
 * reach of a push of the team that takes them and without it, and the outer
 * ones' with it (#1848).
 */
export const innerTowersByReach = (
	games: readonly GameDigest[],
): Omit<RealProInnerTowers, "provenance" | "games"> => ({
	outerWithReach: exposedWhile(games, "outer", true),
	withReach: exposedWhile(games, "inner", true),
	withoutReach: exposedWhile(games, "inner", false),
});

/** Where a team's first inhibitor counts from: 20:00, as `firstInhibitorMinutes`. */
const inhibitorFrom = 20 * 60;
/** A fight that kills this many of a team is a big one for its rival (K21). */
const bigFight = 3;
/** Seconds after a base turret in which its inhibitor follows it (#1848). */
const chainSeconds = 15;
const baseTier = 3;

type Counts = [number, number, number];

/** The second of each team's first inhibitor, if it took one. */
function firstInhibitor(game: GameDigest, team: Team) {
	return game.objectives.find(
		([, kind, by]) => kind === "inhibitor" && by === team,
	)?.[0];
}

/**
 * The fights from 20:00 that killed 3 or more of `team`'s rival before
 * `team`'s first inhibitor: the rival's lanes `team` had opened at the last
 * death, their inner tower down, and whether that first inhibitor came
 * within 60 s.
 */
function bigFightsOf(game: GameDigest, team: Team) {
	const first = firstInhibitor(game, team);
	const until = first ?? game.end;
	const opened = game.turrets
		.filter(([, owner, , tier]) => owner !== team && tier === innerTier)
		.map(([second]) => second);
	return fightsOf(game.deaths).flatMap((deaths) => {
		const last = deaths.at(-1)?.[0] ?? 0;
		const lost = deaths.filter(([, pid]) => teamOf(pid) !== team).length;
		if (lost < bigFight || last < inhibitorFrom || last >= until) return [];
		return [
			{
				open: opened.filter((second) => second <= last).length,
				converted: first !== undefined && first <= last + conversionWindow,
			},
		];
	});
}

/**
 * Those big fights by how many lanes were open (one, two or three) and
 * those that ended in the first inhibitor (#1848). With none open, the base
 * cannot fall that fast and the fight counts nowhere.
 */
export function bigFightInhibitors(
	games: readonly GameDigest[],
): RealProTowers["bigFights"] {
	const fights: Counts = [0, 0, 0];
	const inhibitors: Counts = [0, 0, 0];
	const add = (counts: Counts, open: number) => {
		counts[open - 1] = (counts[open - 1] ?? 0) + 1;
	};
	for (const game of games)
		for (const team of teams)
			for (const { open, converted } of bigFightsOf(game, team)) {
				if (open === 0) continue;
				add(fights, open);
				if (converted) add(inhibitors, open);
			}
	return { fights, inhibitors };
}

/** The seconds of the last deaths of the fights `team` won. */
const wonFights = (game: GameDigest, team: Team) =>
	fightsOf(game.deaths)
		.filter((deaths) => fightWinner(deaths) === team)
		.map((deaths) => deaths.at(-1)?.[0] ?? 0);

/** `team`'s base turrets: whether it won a fight in the 60 s before, and whether an inhibitor of its own followed. */
function baseTurretsOf(game: GameDigest, team: Team) {
	const won = wonFights(game, team);
	const inhibitors = game.objectives
		.filter(([, kind, by]) => kind === "inhibitor" && by === team)
		.map(([second]) => second);
	const used = new Set<number>();
	return game.turrets
		.filter(([, owner, , tier]) => owner !== team && tier === baseTier)
		.map(([second]) => {
			const next = inhibitors.findIndex(
				(at, index) =>
					at >= second && at <= second + chainSeconds && !used.has(index),
			);
			if (next >= 0) used.add(next);
			return {
				afterFight: won.some(
					(last) => last <= second && second <= last + conversionWindow,
				),
				followed: next >= 0,
			};
		});
}

/**
 * The base turrets whose taker took an inhibitor within 15 s after them,
 * each inhibitor following one turret only, and all that fell: in the 60 s
 * after a fight their taker won, and the rest (#1848).
 */
export function baseTurretChain(
	games: readonly GameDigest[],
): RealProTowers["baseTurretChain"] {
	const turrets = games.flatMap((game) =>
		teams.flatMap((team) => baseTurretsOf(game, team)),
	);
	const count = (after: boolean): [number, number] => {
		const all = turrets.filter(({ afterFight }) => afterFight === after);
		return [all.filter(({ followed }) => followed).length, all.length];
	};
	return { afterFight: count(true), alone: count(false) };
}

/** The seconds from 20:00 to `team`'s first inhibitor in which it had a base turret of its rival exposed without reach, one per lane, and those that fell. */
function baseWithoutReachOf(game: GameDigest, team: Team) {
	const up = playersUp(game);
	const until = Math.min(
		game.end - 1,
		firstInhibitor(game, team) ?? Number.POSITIVE_INFINITY,
	);
	const fall = (lane: Lane, tier: number) =>
		game.turrets.find(
			([, owner, where, level]) =>
				owner !== team && where === lane && level === tier,
		)?.[0] ?? Number.POSITIVE_INFINITY;
	const exposed = lanes.map((lane) => ({
		from: fall(lane, innerTier),
		to: fall(lane, baseTier),
	}));
	let turrets = 0;
	let seconds = 0;
	for (let second = inhibitorFrom; second <= until; second++) {
		const standing = exposed.filter(
			({ from, to }) => from < second && second <= to,
		);
		if (standing.length === 0 || hasReach(game, up, team, second)) continue;
		seconds += standing.length;
		turrets += standing.filter(({ to }) => to === second).length;
	}
	return { turrets, seconds };
}

/**
 * The base turrets that each team took without the reach of a push before
 * its first inhibitor, and the seconds they stood exposed to it (#1848).
 */
export function baseWithoutReach(
	games: readonly GameDigest[],
): RealProTowers["baseWithoutReach"] {
	const found = games.flatMap((game) =>
		teams.map((team) => baseWithoutReachOf(game, team)),
	);
	return {
		turrets: found.reduce((sum, { turrets }) => sum + turrets, 0),
		seconds: found.reduce((sum, { seconds }) => sum + seconds, 0),
	};
}
