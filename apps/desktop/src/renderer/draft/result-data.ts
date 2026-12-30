import {
	type Drake,
	GAP_RATING,
	type MapSnapshot,
	type MatchView,
	ROLES,
	type Role,
	type SeriesSummary,
} from "@rift-legends/contracts";
import { completesSoul, drakesBefore, NO_DRAKES } from "../match/drake-causes";

type Fact = MatchView["facts"][number];
type Ended = Extract<Fact, { type: "match.ended" }>;
type Event = Extract<Fact, { type: "match.event" }>;

/** One player's line of a game, with the side and role the core's order implies. */
type PlayerLine = Ended["players"][number] & {
	side: "blue" | "red";
	role: Role;
	/** CS at the nexus' second, from the map's last snapshot (#1174). */
	cs?: number | undefined;
	/** Gold over the rival in the same role at 15:00; none if the map ended before (#1300). */
	gd15?: number;
	/** Kills without assists (#1300; plan 42, G2). */
	soloKills?: number;
};

/** A game read from `match.view`: nothing here is computed from the simulation. */
export interface GameResult {
	game: number;
	blue: string;
	red: string;
	winner: string;
	/** In seconds. */
	duration: number;
	lines: PlayerLine[];
	kills: { blue: number; red: number };
	/** The decisive events; `soul` on a dragon that completed one (#913). */
	disputes: (Event & { soul?: true })[];
	multikills?: Ended["multikills"];
	/** The pair behind the chemistry cause, when it is not even (#1784). */
	chemistry?: MatchView["chemistry"];
	/** Objectives taken from the pit by the opposing jungler (#1015). */
	steals?: Event[];
	/** The map's minute-by-minute snapshots, for the gold chart (#1082). */
	snapshots?: readonly MapSnapshot[];
	/** What each side took, from the map at the second the nexus fell; unknown without snapshots. */
	objectives?: Record<"blue" | "red", Objectives>;
}

/** Structures destroyed and objectives taken by one side. */
interface Objectives {
	towers: number;
	dragons: number;
	/** Their types, in the order taken; none in older games (#913). */
	drakes?: readonly Drake[];
	soul?: Drake;
	barons: number;
}

type MapSide = MapSnapshot["blue"];

/** Towers a side took: the ones its rival lost, nexus towers included. */
const towersLost = (side: MapSide) =>
	side.towers.top + side.towers.mid + side.towers.bot + side.nexusTowers;

const taken = (own: MapSide, rival: MapSide): Objectives => ({
	towers: towersLost(rival),
	dragons: own.dragons,
	...(own.drakes && { drakes: own.drakes }),
	...(own.soulType && { soul: own.soulType }),
	barons: own.barons,
});

const objectivesOf = ({
	blue,
	red,
}: MapSnapshot): Record<"blue" | "red", Objectives> => ({
	blue: taken(blue, red),
	red: taken(red, blue),
});

const MINUTE_15 = 15;

/**
 * Each player's gold minus that of the other player in the same role, at
 * 15:00 (#1300). It pairs players by role, so the sign follows the player,
 * never the side or the order of the teams. Empty if the map ended earlier.
 */
export function goldDiffAt15(
	lines: readonly { player: string; role: Role }[],
	snapshots: readonly {
		minute: number;
		players: readonly { player: string; gold: number }[];
	}[],
	duration: number,
): Map<string, number> {
	const at15 = snapshots.find(({ minute }) => minute === MINUTE_15);
	if (!at15 || duration < MINUTE_15 * 60) return new Map();
	const gold = new Map(at15.players.map((p) => [p.player, p.gold]));
	const diffs = new Map<string, number>();
	for (const line of lines) {
		const rival = lines.find(
			(other) => other.role === line.role && other.player !== line.player,
		);
		const mine = gold.get(line.player);
		const theirs = rival && gold.get(rival.player);
		if (mine !== undefined && theirs !== undefined)
			diffs.set(line.player, mine - theirs);
	}
	return diffs;
}

/**
 * How many kills each player scored without assists, from the map's events: as
 * the pros' data and the season count them (#1300; plan 42, G2). The event's
 * own `soloKill` mark is only for the duels of the lanes.
 */
export function soloKillsOf(
	events: readonly {
		kills: readonly { killer: string; assists: readonly string[] }[];
	}[],
): Map<string, number> {
	const counts = new Map<string, number>();
	for (const { kills } of events)
		for (const { killer, assists } of kills)
			if (assists.length === 0)
				counts.set(killer, (counts.get(killer) ?? 0) + 1);
	return counts;
}

/** `match.ended` lists blue's five in role order, then red's. */
export function readGame(view: MatchView): GameResult | null {
	const started = view.facts.find((f) => f.type === "match.started");
	const ended = view.facts.find((f) => f.type === "match.ended");
	if (started?.type !== "match.started" || ended?.type !== "match.ended") {
		return null;
	}
	const last = view.snapshots.at(-1);
	const csOf = new Map(last?.players.map((p) => [p.player, p.cs]));
	const events = view.facts.filter((f) => f.type === "match.event");
	const drakes = drakesBefore(events);
	const roled = ended.players.map((player, i) => ({
		...player,
		side: i < ROLES.length ? ("blue" as const) : ("red" as const),
		role: ROLES[i % ROLES.length] as Role,
	}));
	const gd15 = goldDiffAt15(roled, view.snapshots, ended.duration);
	const solo = soloKillsOf(events);
	const lines = roled.map((player) => {
		const cs = csOf.get(player.player);
		const gd = gd15.get(player.player);
		return {
			...player,
			...(cs !== undefined && { cs }),
			...(gd !== undefined && { gd15: gd }),
			soloKills: solo.get(player.player) ?? 0,
		};
	});
	const killsOf = (side: "blue" | "red") =>
		lines.filter((l) => l.side === side).reduce((n, l) => n + l.kills, 0);
	return {
		game: view.game,
		blue: started.blue,
		red: started.red,
		winner: ended.winner,
		duration: ended.duration,
		lines,
		kills: { blue: killsOf("blue"), red: killsOf("red") },
		multikills: ended.multikills,
		chemistry: view.chemistry,
		steals: events.filter((e) => e.steal),
		snapshots: view.snapshots,
		...(last && { objectives: objectivesOf(last) }),
		disputes: ended.decisive.flatMap(({ event }) => {
			const found = events[event];
			if (!found) return [];
			return completesSoul(found, drakes[event] ?? NO_DRAKES)
				? [{ ...found, soul: true as const }]
				: [found];
		}),
	};
}

/** Seconds as `m:ss`. */
export const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** When an event happened: its minute is the one being played (#1025). */
export const eventClock = (event: { minute: number; second: number }) =>
	clock((event.minute - 1) * 60 + event.second);

/** Per 10,000, as a whole percentage. */
export const percent = (share: number) => Math.round(share / 100);

/** CS per minute of a player in a game, with one decimal (#1174). */
export const csPerMinute = (cs: number, duration: number) =>
	duration > 0 ? Math.round((cs * 600) / duration) / 10 : 0;

/** Damage per minute of a player in a game, whole numbers. */
export const dpm = (damage: number, duration: number) =>
	duration > 0 ? Math.round((damage * 60) / duration) : 0;

/**
 * The sides of a game from left to right: blue first, unless the series puts
 * the other team on the left, so a series reads the same in every map.
 */
export const sidesOf = (
	game: GameResult,
	leftTeam?: string,
): readonly ["blue" | "red", "blue" | "red"] =>
	leftTeam !== undefined && game.red === leftTeam && game.blue !== leftTeam
		? ["red", "blue"]
		: ["blue", "red"];

/** The side a team played in a game. */
export const sideIn = (game: GameResult, team: string): "blue" | "red" =>
	game.blue === team ? "blue" : "red";

/** One role of a comparison: who leads and by how much, as plain numbers. */
export interface RoleGap {
	role: Role;
	/** The team ahead on rating; null if tied. */
	team: string | null;
	/** Rating points the leader has; never negative. */
	points: number;
	/** Gold the leader has over the other; negative if the other team has more. */
	gold: number;
	/** The rating difference passes the threshold. */
	gap: boolean;
	/** The two players of the role: blue then red in a game, first team then second in a series. */
	players: readonly [LanePlayer, LanePlayer];
}

/** Who played a role: the player, their team, their champion and their rating. */
export interface LanePlayer {
	player: string;
	team: string;
	champion: string;
	/** Out of 100; in a series, the mean of the games they played, to one decimal. */
	rating: number;
}

/**
 * The champion a player played most in these games; on a tie, the one of
 * their best-rated game (#437).
 */
function mostPlayed(
	games: readonly GameResult[],
	player: string,
): string | undefined {
	const played = new Map<string, { count: number; best: number }>();
	for (const game of games) {
		const line = game.lines.find((l) => l.player === player);
		if (!line) continue;
		const seen = played.get(line.champion) ?? { count: 0, best: -1 };
		played.set(line.champion, {
			count: seen.count + 1,
			best: Math.max(seen.best, line.rating),
		});
	}
	return [...played].sort(
		([, a], [, b]) => b.count - a.count || b.best - a.best,
	)[0]?.[0];
}

const laneOf = (game: GameResult, side: "blue" | "red", role: Role) => {
	const line = game.lines.find((l) => l.side === side && l.role === role);
	return {
		player: line?.player ?? "",
		team: game[side],
		champion: line?.champion ?? "",
		rating: line?.rating ?? 0,
	};
};

/** The gaps of one game, as the core summarised them. */
export function gapsOfGame(
	game: GameResult,
	summary: SeriesSummary | undefined,
): RoleGap[] {
	const lines = summary?.lanes.find((l) => l.game === game.game)?.lines ?? [];
	return lines.map((line) => {
		const lead = line.favored === "red" ? -1 : 1;
		return {
			role: line.role,
			team: line.favored === null ? null : game[line.favored],
			points: Math.abs(line.rating),
			gold: line.gold * lead,
			gap: line.gap,
			players: [
				laneOf(game, "blue", line.role),
				laneOf(game, "red", line.role),
			],
		};
	});
}

/**
 * The mean gaps of all the games, per role, between the two teams. Sides swap
 * between games, so each game is read from the team's point of view.
 */
export function gapsOfSeries(
	games: readonly GameResult[],
	summary: SeriesSummary | undefined,
	/** The team shown first and in blue: the banner's (#1088); by default the first map's blue. */
	leftTeam?: string,
): RoleGap[] {
	const first = games[0];
	if (!first || !summary) return [];
	const teamA = leftTeam ?? first.blue;
	const teamB = teamA === first.blue ? first.red : first.blue;
	return ROLES.map((role) => {
		let rating = 0;
		let gold = 0;
		for (const game of games) {
			const line = summary.lanes
				.find((l) => l.game === game.game)
				?.lines.find((l) => l.role === role);
			if (!line) continue;
			const sign = game.blue === teamA ? 1 : -1;
			rating += line.rating * sign;
			gold += line.gold * sign;
		}
		const meanRating = rating / games.length;
		const meanGold = Math.round(gold / games.length);
		const lead = meanRating < 0 ? -1 : 1;
		return {
			role,
			team: meanRating === 0 ? null : meanRating > 0 ? teamA : teamB,
			points: Math.round(Math.abs(meanRating) * 10) / 10,
			gold: meanGold * lead,
			gap: Math.abs(meanRating) > GAP_RATING,
			players: [teamA, teamB].map((team) => {
				const player =
					first.lines.find((l) => l.team === team && l.role === role)?.player ??
					"";
				const ratings = games.flatMap((game) =>
					game.lines.filter((l) => l.player === player).map((l) => l.rating),
				);
				const total = ratings.reduce((sum, rating) => sum + rating, 0);
				return {
					player,
					team,
					champion: mostPlayed(games, player) ?? "",
					rating: Math.round((total / Math.max(1, ratings.length)) * 10) / 10,
				};
			}) as [LanePlayer, LanePlayer],
		};
	});
}
