import type { RealProPlays } from "@rift-legends/contracts/real-pro-plays";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import {
	absences,
	bp,
	fightsOf,
	levelAt,
	percentile,
	roleOf,
	roles,
	teamOf,
} from "./timeline-stats.ts";
import { turretsNear, type Zone, zoneAt } from "./timeline-zones.ts";
import type { GameDigest, Kill, Team } from "./timelines.ts";

/** Kinds of play per game (plan 45, #1394): aggregates only, no game is kept. */
type Variety = RealTimelines["variety"];
type PickZone = keyof Variety["single"]["from14Zones"];
type Role = (typeof roles)[number];

/** The end of the laning phase, as the bands of plan 45 count it. */
const laningEnd = 14 * 60;
const plateSpan = 5 * 60;
const lastPlateSpan = 35 * 60;

/** The participant of `team` in `role`. */
const playerOf = (team: Team, role: Role) =>
	roles.indexOf(role) + (team === 100 ? 1 : 6);
const sideOf = (team: Team) => (team === 100 ? "blue" : "red");
const early = ([second]: Kill) => second < laningEnd;

/** How many per game, from one count per game. */
export function perGame(counts: number[]): Variety["ganks"] {
	const sorted = [...counts].sort((a, b) => a - b);
	const total = counts.reduce((sum, value) => sum + value, 0);
	return {
		games: counts.length,
		per100: counts.length ? Math.round((total * 100) / counts.length) : 0,
		p10: percentile(sorted, 10),
		p50: percentile(sorted, 50),
		p90: percentile(sorted, 90),
	};
}

const countOf = (
	games: readonly GameDigest[],
	count: (game: GameDigest) => number,
) => perGame(games.map(count));

/** The killer's team took part through its player in `role`. */
function involves([, victim, killer, assists]: Kill, role: Role) {
	const player = playerOf(teamOf(victim) === 100 ? 200 : 100, role);
	return killer === player || assists.includes(player);
}

const zoneOf = ([, , , , x, y]: Kill) => zoneAt(x, y);
const isLane = (zone: Zone) => zone.startsWith("lane-");

export function isGank(kill: Kill) {
	return (
		early(kill) &&
		roleOf(kill[1]) !== "jungle" &&
		isLane(zoneOf(kill)) &&
		involves(kill, "jungle")
	);
}

/** A roam kill (K70): before 14:00, in another lane with the killer's mid or support. */
export function isRoam(kill: Kill) {
	if (!early(kill)) return false;
	const zone = zoneOf(kill);
	const midAway = zone === "lane-top" || zone === "lane-bot";
	const supportAway = zone === "lane-top" || zone === "lane-mid";
	return (
		(midAway && involves(kill, "mid")) ||
		(supportAway && involves(kill, "support"))
	);
}

const ownJungle = (kill: Kill) =>
	zoneOf(kill).startsWith(`jungle-${sideOf(teamOf(kill[1]))}-`);

/** `team`'s turret in `lane` and `tier` still stands at `second`. */
const standing =
	(game: GameDigest, team: Team, second: number) =>
	({ lane, tier }: { lane: string; tier: number }) =>
		!game.turrets.some(
			([fell, owner, where, which]) =>
				owner === team && where === lane && which === tier && fell <= second,
		);

export function diveKill(game: GameDigest, [second, victim, , , x, y]: Kill) {
	const team = teamOf(victim);
	return turretsNear(team, x, y).some(standing(game, team, second));
}

export function diverDeath(
	game: GameDigest,
	[second, victim, , , x, y, turret]: Kill,
) {
	const enemy: Team = teamOf(victim) === 100 ? 200 : 100;
	return (
		turret === 1 && turretsNear(enemy, x, y).some(standing(game, enemy, second))
	);
}

/** Whether every death of a fight was in a lane, by its kill's place. */
export function inLane(game: GameDigest, deaths: GameDigest["deaths"]) {
	return deaths.every(([second, pid]) => {
		const kill = game.kills.find(
			([at, victim]) => at === second && victim === pid,
		);
		return kill !== undefined && isLane(zoneAt(kill[4], kill[5]));
	});
}

/** Kill moments (K20's fights) with their first second and deaths. */
const momentsOf = (game: GameDigest) => fightsOf(game.deaths);

function pickZone(kill: Kill): PickZone {
	const zone = zoneOf(kill);
	if (
		zone === "lane-top" ||
		zone === "lane-mid" ||
		zone === "lane-bot" ||
		zone === "river"
	)
		return zone;
	if (zone.endsWith("-pit")) return "pit";
	if (zone.startsWith("base-")) return "base";
	return ownJungle(kill) ? "own-jungle" : "enemy-jungle";
}

const noRoles = (): Record<Role, number> => ({
	top: 0,
	jungle: 0,
	mid: 0,
	bot: 0,
	support: 0,
});

/** Adds the killer's role of `kill`; an execution (no champion) has none. */
function countKiller(tally: Record<Role, number>, [, , killer]: Kill) {
	if (killer > 0) tally[roleOf(killer)]++;
}

/**
 * Kills by the set of roles that assisted them, by the killer's role (#1396):
 * 16 counts, where bit `i` of the index is the `i`-th of the other four roles.
 */
type AssistSets = Record<Role, number[]>;
const noSets = (): AssistSets => ({
	top: Array.from({ length: 16 }, () => 0),
	jungle: Array.from({ length: 16 }, () => 0),
	mid: Array.from({ length: 16 }, () => 0),
	bot: Array.from({ length: 16 }, () => 0),
	support: Array.from({ length: 16 }, () => 0),
});

/** A player who died up to this many seconds before a kill can still assist it (the sim's `ASSIST_WINDOW`). */
const assistWindow = 10;

/** Every teammate of `kill`'s killer could assist it: up, or dead at most `assistWindow` seconds. */
function fullTeam(game: GameDigest, [second, , killer]: Kill) {
	const team = teamOf(killer);
	return !absences(game).some(
		({ pid, from, to }) =>
			pid !== killer &&
			teamOf(pid) === team &&
			from < second - assistWindow &&
			to > second,
	);
}

/**
 * Adds `kill` to its killer's role under the set of its assistants' roles,
 * only if the killer's whole team could assist it (#1396); an execution does
 * not count.
 */
function countAssistSet(sets: AssistSets, game: GameDigest, kill: Kill) {
	const [, , killer, assists] = kill;
	if (killer <= 0 || !fullTeam(game, kill)) return;
	const role = roleOf(killer);
	const helped = new Set(assists.map(roleOf));
	const index = roles
		.filter((other) => other !== role)
		.reduce(
			(mask, other, bit) => (helped.has(other) ? mask + 2 ** bit : mask),
			0,
		);
	const counts = sets[role];
	counts[index] = (counts[index] ?? 0) + 1;
}

/** The kill of the death of `victim` at `second`, if it has one. */
const killOf = (game: GameDigest, [second, victim]: [number, number]) =>
	game.kills.find(([at, who]) => at === second && who === victim);

/** A game's moments of a single death, before 14:00 and from 14:00 (the picks). */
function loneDeaths(game: GameDigest) {
	const lone = momentsOf(game).flatMap((deaths) =>
		deaths.length === 1 && deaths[0] ? [deaths[0]] : [],
	);
	const picks = lone.filter(([second]) => second >= laningEnd);
	return { before14: lone.length - picks.length, picks };
}

function singles(games: readonly GameDigest[]): Variety["single"] {
	const from14Roles = noRoles();
	const from14Zones: Variety["single"]["from14Zones"] = {
		"lane-top": 0,
		"lane-mid": 0,
		"lane-bot": 0,
		"own-jungle": 0,
		"enemy-jungle": 0,
		river: 0,
		pit: 0,
		base: 0,
	};
	const before14: number[] = [];
	const from14: number[] = [];
	for (const game of games) {
		const lone = loneDeaths(game);
		before14.push(lone.before14);
		from14.push(lone.picks.length);
		for (const death of lone.picks) {
			from14Roles[roleOf(death[1])]++;
			const kill = killOf(game, death);
			if (kill) from14Zones[pickZone(kill)]++;
		}
	}
	return {
		before14: perGame(before14),
		from14: perGame(from14),
		from14Roles,
		from14Zones,
	};
}

function grubs(games: readonly GameDigest[]): Variety["grubs"] {
	const tally = { taken: 0, sweep: 0, split: 0, none: 0 };
	for (const game of games) {
		const blue = game.grubs.filter(([, team]) => team === 100).length;
		const red = game.grubs.length - blue;
		tally.taken += game.grubs.length;
		if (!game.grubs.length) tally.none++;
		else if (blue && red) tally.split++;
		else tally.sweep++;
	}
	return {
		games: games.length,
		takenPer100: games.length
			? Math.round((tally.taken * 100) / games.length)
			: 0,
		sweepBp: bp(tally.sweep, games.length),
		splitBp: bp(tally.split, games.length),
		noneBp: bp(tally.none, games.length),
	};
}

function plates(games: readonly GameDigest[]): Variety["plates"] {
	const spans = Array.from({ length: lastPlateSpan / plateSpan + 1 }, () => 0);
	for (const game of games)
		for (const [, , second] of game.plates) {
			const span = Math.min(Math.floor(second / plateSpan), spans.length - 1);
			spans[span] = (spans[span] ?? 0) + 1;
		}
	return {
		perGame: countOf(games, (game) => game.plates.length),
		spans: spans.map((plates, index) => ({
			from: (index * plateSpan) / 60,
			plates100: games.length ? Math.round((plates * 100) / games.length) : 0,
		})),
	};
}

function dives(games: readonly GameDigest[]): Variety["dives"] {
	const kills = games.map((game) =>
		game.kills.filter((kill) => diveKill(game, kill)),
	);
	const deaths = games.map(
		(game) => game.kills.filter((kill) => diverDeath(game, kill)).length,
	);
	const won = kills.reduce((sum, list) => sum + list.length, 0);
	const lost = deaths.reduce((sum, count) => sum + count, 0);
	return {
		kills: perGame(kills.map((list) => list.length)),
		killsBefore14: perGame(kills.map((list) => list.filter(early).length)),
		diverDeaths: perGame(deaths),
		successBp: bp(won, won + lost),
	};
}

function invades(games: readonly GameDigest[]): Variety["invades"] {
	const level1 = games.map(
		(game) =>
			game.deaths.filter(([second, pid]) => levelAt(game, pid, second) === 1)
				.length,
	);
	const deaths = level1.reduce((sum, count) => sum + count, 0);
	const withAny = level1.filter((count) => count > 0).length;
	return {
		kills: countOf(
			games,
			(game) =>
				game.kills.filter((kill) => early(kill) && ownJungle(kill)).length,
		),
		level1: { deaths, gamesWith: withAny, bp: bp(withAny, games.length) },
	};
}

const byLane = () => ({
	"lane-top": noRoles(),
	"lane-mid": noRoles(),
	"lane-bot": noRoles(),
});

/** Who scores the gank kills and who assisted together, by the lane of the kill (#1396). */
function gankRoles(games: readonly GameDigest[]) {
	const killers = byLane();
	const sets = {
		"lane-top": noSets(),
		"lane-mid": noSets(),
		"lane-bot": noSets(),
	};
	for (const game of games)
		for (const kill of game.kills.filter(isGank)) {
			const zone = zoneOf(kill);
			if (zone === "lane-top" || zone === "lane-mid" || zone === "lane-bot") {
				countKiller(killers[zone], kill);
				countAssistSet(sets[zone], game, kill);
			}
		}
	return { killers, sets };
}

/** Who scores and who assists the kills of the moments of two or more deaths from 14:00 (#1396). */
function fightRoles(games: readonly GameDigest[]) {
	const killers = noRoles();
	const sets = noSets();
	for (const game of games)
		for (const deaths of momentsOf(game)) {
			if (deaths.length < 2 || (deaths[0]?.[0] ?? 0) < laningEnd) continue;
			for (const death of deaths) {
				const kill = killOf(game, death);
				if (!kill) continue;
				countKiller(killers, kill);
				countAssistSet(sets, game, kill);
			}
		}
	return { killers, sets };
}

/** Who scores and who assists the picks: the single deaths from 14:00 (#1396). */
function huntRoles(games: readonly GameDigest[]) {
	const killers = noRoles();
	const sets = noSets();
	for (const game of games)
		for (const death of loneDeaths(game).picks) {
			const kill = killOf(game, death);
			if (!kill) continue;
			countKiller(killers, kill);
			countAssistSet(sets, game, kill);
		}
	return { killers, sets };
}

/** The killers and assistant sets of the pro plays (#1396). */
export function playsAggregate(
	games: readonly GameDigest[],
): Pick<RealProPlays, "killers" | "assistSets"> {
	const hunts = huntRoles(games);
	const fights = fightRoles(games);
	const ganks = gankRoles(games);
	return {
		killers: {
			hunt: hunts.killers,
			fight: fights.killers,
			gank: ganks.killers,
		},
		assistSets: { hunt: hunts.sets, fight: fights.sets, gank: ganks.sets },
	};
}

export function varietyAggregate(
	games: readonly GameDigest[],
): Omit<Variety, "loneGanks"> {
	return {
		moments: {
			all: countOf(games, (game) => momentsOf(game).length),
			before14: countOf(
				games,
				(game) =>
					momentsOf(game).filter(([first]) => (first?.[0] ?? 0) < laningEnd)
						.length,
			),
		},
		single: singles(games),
		ganks: countOf(games, (game) => game.kills.filter(isGank).length),
		plates: plates(games),
		grubs: grubs(games),
		dives: dives(games),
		invades: invades(games),
		roams: countOf(games, (game) => game.kills.filter(isRoam).length),
	};
}
