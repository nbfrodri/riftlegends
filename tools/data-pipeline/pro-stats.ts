import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { RealTimelines } from "@rift-legends/contracts/real-timelines";
import type { Role } from "./attributes.ts";
import { compare } from "./queries.ts";
import { type RoleMap, rolesOf } from "./timeline-roles.ts";
import { bp, spread, teamOf } from "./timeline-stats.ts";
import type { GameDigest, Team, TimelineGame } from "./timelines.ts";

/**
 * Last season's pro stats (plan 42, E1; #1329): sums per league, player and
 * role, and per league and team, from the scoreboard lines of the snapshots
 * and the timelines that Leaguepedia keeps. The sums have the keys of
 * `StatSums` and `TeamStatSums` (`packages/contracts/stats.ts`). Only sums
 * are published, never a game (D8). LPL has no timelines: its timeline
 * counters stay at 0, its CS and dragons come from the scoreboard.
 */

const roles: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
const sides = ["blue", "red"] as const;
const teamOfSide: Record<(typeof sides)[number], Team> = {
	blue: 100,
	red: 200,
};

const playerSumKeys = [
	"games",
	"wins",
	"seconds",
	"kills",
	"deaths",
	"assists",
	"gold",
	"damage",
	"vision",
	"teamKills",
	"teamDeaths",
	"teamGold",
	"teamDamage",
	"csGames",
	"csSeconds",
	"cs",
	"detailedGames",
	"detailedSeconds",
	"damageTaken",
	"teamDamageTaken",
	"soloKills",
	"firstBloodKills",
	"firstBloodAssists",
	"wardGames",
	"wardSeconds",
	"wardsPlaced",
	"wardsCleared",
	"controlWards",
	"games10",
	"goldDiff10",
	"csDiff10",
	"xpDiff10",
	"games15",
	"goldDiff15",
	"csDiff15",
	"xpDiff15",
] as const;
const teamSumKeys = [
	"games",
	"wins",
	"seconds",
	"firstBloods",
	"firstTowers",
	"firstDragons",
	"heralds",
	"firstBarons",
	"dragons",
	"dragonsAgainst",
	"dragonGames",
	"detailedGames",
] as const;

export type PlayerStatRow = {
	league: string;
	player: string;
	role: Role;
} & Record<(typeof playerSumKeys)[number], number>;
export type TeamStatRow = { league: string; team: string } & Record<
	(typeof teamSumKeys)[number],
	number
>;

const zeros = <K extends string>(keys: readonly K[]) =>
	Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;

type Game = RealSnapshot["games"][number];
type Line = Game["lines"][number];

/** The first of each objective the digest records, by the side that took it. */
function firstOf(
	digest: GameDigest,
	kind: "tower" | "dragon" | "herald" | "baron",
) {
	return digest.objectives.find(([, taken]) => taken === kind)?.[2];
}

/**
 * The first death, when it was a kill with a champion as killer; an execution
 * is no first blood (S1). `kills` skips deaths without a position, so its
 * first entry only counts if it is the first death.
 */
function firstBloodOf({ deaths: [death], kills: [first] }: GameDigest) {
	if (!first || first[2] === 0) return null;
	if (first[0] !== death?.[0] || first[1] !== death[1]) return null;
	const [, , killer, assists] = first;
	return { killer, assists };
}

function addLaneDifferences(
	sums: PlayerStatRow,
	detail: GameDigest["players"],
	pid: number,
	rival: number,
) {
	// The 15:00 mark only counts with the 10:00 one (I3).
	for (const [marks, at] of [
		[detail.at10, "10"],
		[detail.at15, "15"],
	] as const) {
		const mine = marks?.[pid - 1];
		const theirs = marks?.[rival - 1];
		if (!mine || !theirs) break;
		sums[`games${at}`]++;
		sums[`goldDiff${at}`] += mine[0] - theirs[0];
		sums[`csDiff${at}`] += mine[1] - theirs[1];
		sums[`xpDiff${at}`] += mine[2] - theirs[2];
	}
}

function addScoreboard(
	sums: PlayerStatRow,
	line: Line,
	won: boolean,
	seconds: number,
	total: (pick: (line: Line) => number | undefined) => number,
) {
	sums.games++;
	if (won) sums.wins++;
	sums.seconds += seconds;
	sums.kills += line.kills ?? 0;
	sums.deaths += line.deaths ?? 0;
	sums.assists += line.assists ?? 0;
	sums.gold += line.gold ?? 0;
	sums.damage += line.damageToChampions ?? 0;
	sums.vision += line.visionScore ?? 0;
	sums.teamKills += total((entry) => entry.kills);
	sums.teamDeaths += total((entry) => entry.deaths);
	sums.teamGold += total((entry) => entry.gold);
	sums.teamDamage += total((entry) => entry.damageToChampions);
	if (line.cs !== undefined) {
		sums.csGames++;
		sums.csSeconds += seconds;
		sums.cs += line.cs;
	}
}

function addKillsAndWards(
	sums: PlayerStatRow,
	digest: GameDigest,
	pid: number,
	firstBlood: ReturnType<typeof firstBloodOf> | undefined,
	seconds: number,
) {
	sums.soloKills += digest.kills.filter(
		([, , killer, assists]) => killer === pid && !assists.length,
	).length;
	if (firstBlood?.killer === pid) sums.firstBloodKills++;
	if (firstBlood?.assists.includes(pid)) sums.firstBloodAssists++;
	// The wards have their own sample (#1374): only a game that has them.
	const wards = digest.players.wards[pid - 1];
	if (wards) {
		const [placed, cleared, control] = wards;
		sums.wardGames++;
		sums.wardSeconds += seconds;
		sums.wardsPlaced += placed;
		sums.wardsCleared += cleared;
		sums.controlWards += control;
	}
}

/** Adds one side of a game to its players' rows. */
function addPlayers(
	row: (line: Line, role: Role) => PlayerStatRow,
	game: Game,
	sideIndex: 0 | 1,
	digest: GameDigest | undefined,
	map: RoleMap | undefined,
) {
	const seconds = game.lengthSeconds ?? 0;
	const team = game.teams[sideIndex]?.id;
	// The team's totals count every line, also one without a role (S3).
	const all = game.lines.filter((line) => line.team === team);
	const total = (pick: (line: Line) => number | undefined) =>
		all.reduce((sum, line) => sum + (pick(line) ?? 0), 0);
	const detail = digest?.players;
	const own = map?.sides[sideIndex] ?? null;
	const rivals = map?.sides[1 - sideIndex] ?? null;
	const teamTaken = detail?.damageTaken
		? detail.damageTaken
				.slice(sideIndex * 5, sideIndex * 5 + 5)
				.reduce((sum, value) => sum + value, 0)
		: 0;
	const firstBlood = digest && firstBloodOf(digest);
	for (const line of all) {
		if (!line.role) continue;
		const role = line.role;
		const sums = row(line, role);
		addScoreboard(sums, line, game.winner === team, seconds, total);
		const pid = own?.[role];
		if (!digest || !detail || pid === undefined) continue;
		sums.detailedGames++;
		sums.detailedSeconds += seconds;
		sums.damageTaken += detail.damageTaken?.[pid - 1] ?? 0;
		sums.teamDamageTaken += teamTaken;
		addKillsAndWards(sums, digest, pid, firstBlood, seconds);
		const rival = rivals?.[role];
		if (rival === undefined) continue;
		addLaneDifferences(sums, detail, pid, rival);
	}
}

/** Adds one side of a game to its team's row. */
function addTeam(
	sums: TeamStatRow,
	game: Game,
	sideIndex: 0 | 1,
	digest: GameDigest | undefined,
) {
	const side = teamOfSide[sides[sideIndex]];
	sums.games++;
	if (game.winner === sums.team) sums.wins++;
	sums.seconds += game.lengthSeconds ?? 0;
	const mine = game.teams[sideIndex]?.dragons;
	const theirs = game.teams[1 - sideIndex]?.dragons;
	if (mine !== undefined && theirs !== undefined) {
		sums.dragonGames++;
		sums.dragons += mine;
		sums.dragonsAgainst += theirs;
	}
	if (!digest) return;
	sums.detailedGames++;
	const killer = firstBloodOf(digest)?.killer;
	if (killer !== undefined && teamOf(killer) === side) sums.firstBloods++;
	if (firstOf(digest, "tower") === side) sums.firstTowers++;
	if (firstOf(digest, "dragon") === side) sums.firstDragons++;
	if (firstOf(digest, "herald") === side) sums.heralds++;
	if (firstOf(digest, "baron") === side) sums.firstBarons++;
}

/**
 * Player and team sums of the games of every snapshot (D6, D7, D9), and the
 * timeline sides that had to be re-mapped or dropped by CS (I2).
 */
export function proStatRows(
	timelines: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): {
	players: PlayerStatRow[];
	teams: TeamStatRow[];
	oddities: { remapped: number; dropped: number };
} {
	const digests = new Map(timelines.map(({ id, digest }) => [id, digest]));
	const players = new Map<string, PlayerStatRow>();
	const teams = new Map<string, TeamStatRow>();
	const oddities = { remapped: 0, dropped: 0 };
	for (const snapshot of snapshots) {
		const league = snapshot.league.id;
		const row = (line: Line, role: Role) => {
			const key = JSON.stringify([league, role, line.player]);
			const found =
				players.get(key) ??
				({
					league,
					player: line.player,
					role,
					...zeros(playerSumKeys),
				} as PlayerStatRow);
			players.set(key, found);
			return found;
		};
		for (const game of snapshot.games) {
			const digest = digests.get(game.id);
			const map = digest && rolesOf(game, digest);
			if (map) {
				oddities.remapped += map.remapped;
				oddities.dropped += map.dropped;
			}
			for (const [sideIndex, team] of game.teams.entries()) {
				const index = sideIndex === 0 ? 0 : 1;
				addPlayers(row, game, index, digest, map);
				const key = JSON.stringify([league, team.id]);
				const sums =
					teams.get(key) ??
					({ league, team: team.id, ...zeros(teamSumKeys) } as TeamStatRow);
				teams.set(key, sums);
				addTeam(sums, game, index, digest);
			}
		}
	}
	return {
		players: [...players.values()].sort(
			(a, b) =>
				compare(a.league, b.league) ||
				roles.indexOf(a.role) - roles.indexOf(b.role) ||
				compare(a.player, b.player),
		),
		teams: [...teams.values()].sort(
			(a, b) => compare(a.league, b.league) || compare(a.team, b.team),
		),
		oddities,
	};
}

function addGoldLead(
	leads: number[],
	at15: GameDigest["players"]["at15"],
	pid: number,
	rival: number | undefined,
) {
	const own = at15?.[pid - 1];
	const theirs = rival === undefined ? undefined : at15?.[rival - 1];
	if (own && theirs) leads.push(own[0] - theirs[0]);
}

/**
 * D10: per role, the wards per vision point of the pro games with a timeline
 * (to estimate a simulated game's wards from its vision, P1) and the spread
 * of the gold lead at 15:00 over the lane rival (#1301).
 */
export function roleReference(
	timelines: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): RealTimelines["roles"] {
	const games = new Map(
		snapshots.flatMap((snapshot) =>
			snapshot.games.map((game) => [game.id, game] as const),
		),
	);
	const totals = roles.map(() => ({
		games: 0,
		vision: 0,
		wards: [0, 0, 0],
		gd15: [] as number[],
	}));
	for (const { id, digest } of timelines) {
		const game = games.get(id);
		if (!game) continue;
		const { at15, wards } = digest.players;
		const { sides: placed } = rolesOf(game, digest);
		roles.forEach((role, index) => {
			const entry = totals[index] as (typeof totals)[number];
			for (const side of [0, 1] as const) {
				const pid = placed[side]?.[role];
				if (pid === undefined) continue;
				addGoldLead(entry.gd15, at15, pid, placed[1 - side]?.[role]);
				const team = game.teams[side]?.id;
				const line = game.lines.find(
					(candidate) => candidate.team === team && candidate.role === role,
				);
				const wardCounts = wards[pid - 1];
				if (line?.visionScore === undefined || !wardCounts) continue;
				entry.games++;
				entry.vision += line.visionScore;
				wardCounts.forEach((count, kind) => {
					entry.wards[kind] = (entry.wards[kind] ?? 0) + count;
				});
			}
		});
	}
	return Object.fromEntries(
		roles.map((role, index) => {
			const { games, vision, wards, gd15 } = totals[
				index
			] as (typeof totals)[number];
			const { games: gd15Games, p10, p50, p90 } = spread(gd15);
			return [
				role,
				{
					games,
					wardsPlacedBp: bp(wards[0] ?? 0, vision),
					wardsClearedBp: bp(wards[1] ?? 0, vision),
					controlWardsBp: bp(wards[2] ?? 0, vision),
					gd15: { games: gd15Games, p10, p50, p90 },
				},
			];
		}),
	) as RealTimelines["roles"];
}

export interface StatProvenance {
	source: "Leaguepedia";
	domain: "lol.fandom.com";
	licence: string;
	attribution: string;
	season: number;
}

/** One compact line per row keeps the diffs small, like `lane-pressure.json`. */
export function serializeProStats(
	file:
		| { provenance: StatProvenance; players: readonly PlayerStatRow[] }
		| { provenance: StatProvenance; teams: readonly TeamStatRow[] },
) {
	const [name, rows] =
		"players" in file ? ["players", file.players] : ["teams", file.teams];
	const lines = rows.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"${name}": [\n${lines.join(",\n")}\n\t]\n}\n`;
}
