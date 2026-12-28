import type { RealProBase } from "@rift-legends/contracts/real-pro-base";
import { coreRules as rules } from "../../packages/core/pipeline.ts";
import { baronsUp, pressing } from "./timeline-barons.ts";
import { baseOpen } from "./timeline-closing.ts";
import {
	absences,
	baronBuff,
	buffAge,
	hasNumbers,
	hasReach,
	type PlayersUp,
	playersUp,
	roleOf,
	teamOf,
} from "./timeline-stats.ts";
import type { GameDigest, Lane, Team } from "./timelines.ts";

// How the pros siege the base (#1951): the base turrets taken without the
// reach of a push, the first inhibitors with the baron's buff, the sieges of
// the nexus against defenders who are up, and the pits after a won fight, with
// the barons stolen there. The
// players up at a second are those of the one before, so the deaths of a take
// do not count for it.

type Rate = [number, number];
type Rates = [Rate, Rate, Rate];
type Buff = "alone" | "buffed";
type NexusSieges = RealProBase["nexusSieges"];

const lanes: readonly Lane[] = ["top", "mid", "bot"];
const teams: readonly Team[] = [100, 200];
const innerTier = 2;
const baseTier = 3;
const nexusTier = 4;
/** Where a team's first inhibitor counts from. */
const inhibitorFrom = 20 * 60;
/** Seconds after a base turret in which its inhibitor follows it (#1848). */
const chainSeconds = 15;
/** Seconds after a baron in which its team goes back to its base first. */
const baronReset = 30;
/** Seconds in which a siege of the nexus ends the game, and that tell one from the next. */
const siegeSeconds = 60;
/** Seconds after the start of a siege of the nexus in which its fight starts. */
const siegeFight = 30;
/** Seconds from the first nexus tower to the nexus, the median (K45). */
const nexusLine = 14;
/** Defenders up with which a siege can start without the numbers, at least. */
const fewestDefenders = 3;
/** A side's dragons that give its soul: the next one is an elder. */
const soulDragons = 4;

const rates = (): Rates => [
	[0, 0],
	[0, 0],
	[0, 0],
];
const byBuff = <T>(make: () => T): Record<Buff, T> => ({
	alone: make(),
	buffed: make(),
});
const none = (): Rate => [0, 0];
const rival = (team: Team): Team => (team === 100 ? 200 : 100);

/** One more of `rate`'s whole, in its part if `part`. */
function count(rate: Rate, part: boolean) {
	rate[1]++;
	if (part) rate[0]++;
}

/** When `team` took its first inhibitor, if it took one. */
export const firstInhibitor = (game: GameDigest, team: Team) =>
	game.objectives.find(
		([, kind, by]) => kind === "inhibitor" && by === team,
	)?.[0];

/** How many lanes of its rival `team` has open at a second: their inner tower down. */
export function lanesOpen(game: GameDigest, team: Team) {
	const falls = game.turrets
		.filter(([, owner, , tier]) => owner !== team && tier === innerTier)
		.map(([second]) => second);
	return (second: number) => falls.filter((at) => at < second).length;
}

/** Every game with each team of it. */
export const sides = (games: readonly GameDigest[]) =>
	games.flatMap((game) => {
		const up = playersUp(game);
		return teams.map((team) => ({ game, up, team }));
	});

/** When each base turret of `team`'s rival comes in reach, its inner tower down, and when it falls. */
const baseTurretsOf = (game: GameDigest, team: Team) =>
	lanes.map((lane) => {
		const fall = (tier: number) =>
			game.turrets.find(
				([, owner, where, level]) =>
					owner !== team && where === lane && level === tier,
			)?.[0] ?? Number.POSITIVE_INFINITY;
		return { from: fall(innerTier), to: fall(baseTier) };
	});

/**
 * The base turrets that each team took without the reach of a push before
 * its first inhibitor, by the lanes it had open, the seconds they stood
 * exposed to it and those its first inhibitor followed (#1848, #1951).
 */
export function baseWithoutReach(
	games: readonly GameDigest[],
): RealProBase["baseWithoutReach"] {
	const turrets = rates();
	const followed = none();
	for (const { game, up, team } of sides(games)) {
		const first = firstInhibitor(game, team) ?? Number.POSITIVE_INFINITY;
		const open = lanesOpen(game, team);
		const exposed = baseTurretsOf(game, team);
		const until = Math.min(game.end - 1, first);
		for (let second = inhibitorFrom; second <= until; second++) {
			const standing = exposed.filter(
				({ from, to }) => from < second && second <= to,
			);
			if (standing.length === 0 || hasReach(game, up, team, second)) continue;
			const rate = turrets[open(second) - 1] as Rate;
			for (const { to } of standing) {
				count(rate, to === second);
				if (to === second) count(followed, first <= to + chainSeconds);
			}
		}
	}
	return { turrets, followed };
}

/** The first inhibitors with the baron's buff, from 30 s after it, by the lanes open (#1951). */
export function baronSieges(
	games: readonly GameDigest[],
): RealProBase["baronSieges"] {
	const found = { even: rates(), numbers: rates() };
	for (const { game, up, team } of sides(games)) {
		const first = firstInhibitor(game, team) ?? Number.POSITIVE_INFINITY;
		const open = lanesOpen(game, team);
		const barons = game.objectives.filter(
			([, kind, by]) => kind === "baron" && by === team,
		);
		for (const [baron] of barons) {
			const until = Math.min(baron + baronBuff - 1, first, game.end);
			for (let second = baron + baronReset; second <= until; second++) {
				const how = hasNumbers(up, team, second - 1) ? "numbers" : "even";
				const rate = found[how][open(second) - 1];
				if (rate) count(rate, second === first);
			}
		}
	}
	return found;
}

/** Whether `team` has the baron's buff at `second` and is back from its base. */
export const buffOf = (game: GameDigest, team: Team, second: number): Buff =>
	(buffAge(game, team, second) ?? 0) >= baronReset ? "buffed" : "alone";

/** The seconds a siege of the nexus of `team` starts: a nexus tower with none in the 60 s before. */
const siegeStarts = (game: GameDigest, team: Team) =>
	game.turrets
		.filter(([, owner, , tier]) => owner !== team && tier === nexusTier)
		.map(([second]) => second)
		.filter((at, i, all) => i === 0 || at - (all[i - 1] ?? 0) > siegeSeconds);

/** The sieges of the nexus: how often they start against defenders who are up and which end the game (#1951). */
export function nexusSieges(games: readonly GameDigest[]): NexusSieges {
	const found = {
		starts: byBuff(rates),
		fights: byBuff(none),
		won: byBuff(none),
		quiet: byBuff(none),
		numbers: { long: none(), short: none() },
	};
	for (const { game, up, team } of sides(games)) {
		countOpenBase(found.starts, game, up, team);
		for (const at of siegeStarts(game, team)) {
			const ends = game.winner === team && game.end - at <= siegeSeconds;
			if (hasNumbers(up, team, at - 1)) {
				const lasts = hasNumbers(up, team, at + nexusLine);
				count(found.numbers[lasts ? "long" : "short"], ends);
			} else countSiege(found, game, team, at, ends);
		}
	}
	return found;
}

/** Adds the seconds `team` has its rival's base open without the numbers, and the sieges it starts in them. */
function countOpenBase(
	starts: Record<Buff, Rates>,
	game: GameDigest,
	up: PlayersUp,
	team: Team,
) {
	const sieges = new Set(siegeStarts(game, team));
	for (let second = 1; second <= game.end; second++) {
		if (!baseOpen(game, team, second - 1)) continue;
		if (hasNumbers(up, team, second - 1)) continue;
		const defenders = up(rival(team), second - 1);
		const rate =
			starts[buffOf(game, team, second)][defenders - fewestDefenders];
		if (rate) count(rate, sieges.has(second));
	}
}

/** Adds a siege without the numbers: whether it is fought, who wins it and whether it `ends` the game. */
function countSiege(
	found: Pick<NexusSieges, "fights" | "won" | "quiet">,
	game: GameDigest,
	team: Team,
	at: number,
	ends: boolean,
) {
	const buff = buffOf(game, team, at);
	const deaths = game.deaths.filter(
		([second]) => second >= at && second <= at + siegeFight,
	);
	const fought = deaths.length >= 2;
	count(found.fights[buff], fought);
	const rivals = deaths.filter(([, pid]) => teamOf(pid) !== team).length;
	if (!fought) count(found.quiet[buff], ends);
	else if (2 * rivals > deaths.length) count(found.won[buff], ends);
}

/** The elders of a game, each from its spawn until it falls or the game ends. */
function eldersUp(game: GameDigest) {
	const dragons = { 100: 0, 200: 0 };
	const found: { from: number; to: number; fell: boolean }[] = [];
	let spawn: number | undefined;
	for (const [at, kind, team] of game.objectives) {
		if (kind !== "dragon") continue;
		if (spawn !== undefined) found.push({ from: spawn, to: at, fell: true });
		else if (++dragons[team] < soulDragons) continue;
		spawn = at + rules.objectives.elder.respawn;
	}
	if (spawn !== undefined && spawn < game.end)
		found.push({ from: spawn, to: game.end, fell: false });
	return found;
}

/** The barons and elders taken while the winner of a fight, not of a lone kill, presses his numbers (#1951). */
export function pitsAfterFight(
	games: readonly GameDigest[],
): RealProBase["pits"] {
	const pits = { baron: none(), elderOpen: none(), elderShut: none() };
	for (const game of games) {
		const press = pressing(game);
		/** Where a take at `second` counts: none out of the numbers after a fight. */
		const rateAt = (baron: boolean, second: number) => {
			const now = press(second);
			if (!now || now.lone) return undefined;
			const open = baseOpen(game, now.winner, second - 1);
			if (baron) return open ? pits.baron : undefined;
			return open ? pits.elderOpen : pits.elderShut;
		};
		const up = [
			...baronsUp(game).map((pit) => ({ ...pit, baron: true })),
			...eldersUp(game).map((pit) => ({ ...pit, baron: false })),
		];
		for (const { baron, from, to, fell } of up)
			for (let second = from + 1; second <= to; second++) {
				const rate = rateAt(baron, second);
				if (rate) count(rate, fell && second === to);
			}
	}
	return pits;
}

/**
 * The barons the rival of the winner of a fight, not of a lone kill, takes
 * while he presses his numbers, of those that fall then with the rival's
 * jungler up since that fight ended (#1924). Riot does not mark the steals:
 * outnumbered, right after losing the fight, a take is as good as one.
 */
export function stolenBarons(games: readonly GameDigest[]): Rate {
	const stolen = none();
	for (const game of games) {
		const press = pressing(game);
		const away = absences(game);
		for (const [at, kind, team] of game.objectives) {
			if (kind !== "baron") continue;
			const now = press(at);
			if (!now || now.lone) continue;
			const jungler = away.filter(
				({ pid }) => teamOf(pid) !== now.winner && roleOf(pid) === "jungle",
			);
			if (jungler.some(({ from, to }) => from <= at && now.last < to)) continue;
			count(stolen, team !== now.winner);
		}
	}
	return stolen;
}
