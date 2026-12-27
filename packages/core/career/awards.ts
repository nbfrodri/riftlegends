import { ROLES, type Role } from "@rift-legends/contracts";
import type { StageGraph } from "../competition/stage-model";
import { mvpOf, type SummaryGame } from "../draft/summary";
import { idiv, max } from "../math/int";
import type { Roster, SplitRoster } from "./history";
import { finalPlacings } from "./placings";
import type { Projections } from "./projections";
import type { PlayerStats, TeamStats } from "./stat-rows";

/** What the awards read of a player's games, whatever the champions. */
type AwardStats = Pick<
	PlayerStats,
	| "year"
	| "competition"
	| "player"
	| "role"
	| "games"
	| "rating"
	| "kills"
	| "deaths"
	| "assists"
>;

export interface AwardRows extends Pick<Projections, "honours" | "placings"> {
	/** Of the whole competition or by split: they add up the same. */
	readonly rosters: readonly Roster[];
	readonly players: readonly AwardStats[];
	readonly teams: readonly Pick<
		TeamStats,
		"year" | "competition" | "team" | "games"
	>[];
}

/** One game uses exactly the series result's winner and tie rules (#437). */
export function playerOfGame({ lines, winner }: SummaryGame) {
	return mvpOf([lines], winner);
}

export const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const tenths = (sum: number, games: number) => idiv(sum * 10, games);

export function groupBy<T>(rows: readonly T[], key: (row: T) => string) {
	const groups = new Map<string, T[]>();
	for (const row of rows) {
		const id = key(row);
		const group = groups.get(id);
		if (group) group.push(row);
		else groups.set(id, [row]);
	}
	return groups;
}

type Places = ReadonlyMap<string, { from: number; to: number }>;
interface Results {
	rosters: readonly Roster[];
	players: readonly AwardStats[];
	places: Places;
}

function teamSample(
	rows: readonly Roster[],
	played: ReadonlyMap<string, number>,
) {
	const samples = groupBy(rows, (r) => r.team);
	return [...samples]
		.map(([team, entries]) => ({
			team,
			games: entries.reduce((n, r) => n + r.games, 0),
			teamGames: played.get(team) ?? 0,
		}))
		.filter((s) => s.teamGames > 0 && s.games * 2 >= s.teamGames)
		.sort((a, b) => b.games - a.games || byId(a.team, b.team))[0];
}

/** Combine all roles and champions. A transfer must qualify at a club on
 * its own. Show the qualifying club with the most appearances. */
function competitionMvp(
	{ rosters, players, places }: Results,
	played: ReadonlyMap<string, number>,
) {
	const stats = groupBy(players, (p) => p.player);
	const candidates = [];
	for (const [player, entries] of groupBy(rosters, (r) => r.player)) {
		const sample = teamSample(entries, played);
		if (!sample) continue;
		const { team } = sample;
		let games = 0,
			ratings = 0,
			kills = 0,
			deaths = 0,
			assists = 0;
		for (const row of stats.get(player) ?? []) {
			games += row.games;
			ratings += row.rating;
			kills += row.kills;
			deaths += row.deaths;
			assists += row.assists;
		}
		if (!games) continue;
		candidates.push({
			player,
			team,
			place: places.get(team) ?? null,
			games,
			ratings,
			kills,
			deaths,
			assists,
			best: entries.reduce((n, r) => n + r.best, 0),
			wins: entries.reduce((n, r) => n + r.wins, 0),
		});
	}
	const [winner] = candidates.sort(
		(a, b) =>
			b.best - a.best ||
			b.ratings * a.games - a.ratings * b.games ||
			b.wins - a.wins ||
			byId(a.player, b.player),
	);
	if (!winner) return null;
	const { ratings, ...summary } = winner;
	return { ...summary, rating: tenths(ratings, summary.games) };
}

/** The games of each team in `rosters`, where every game has a full side. */
export const teamGames = (rosters: readonly Roster[]) =>
	new Map(
		[...groupBy(rosters, ({ team }) => team)].map(([team, rows]) => [
			team,
			idiv(
				rows.reduce((sum, { games }) => sum + games, 0),
				ROLES.length,
			),
		]),
	);

/** The MVP of a split (A2), from what each player did in it. */
export const splitMvp = (rosters: readonly SplitRoster[], places: Places) =>
	competitionMvp({ rosters, players: rosters, places }, teamGames(rosters));

function placeBonus(places: Places, team: string) {
	const place = places.get(team)?.from;
	if (!place) return 0;
	if (place === 1) return 5;
	if (place === 2) return 3;
	if (place <= 4) return 2;
	return place <= 6 ? 1 : 0;
}

interface RoleTotal {
	player: string;
	role: Role;
	games: number;
	ratings: number;
	bonus: number;
	best: number;
}

/** Ratings are per champion, but only roster rows know the club at the
 * time. Accumulate the two independently to avoid multiplying either. */
function roleTotals({ rosters, players, places }: Results) {
	const byPlayer = new Map<string, Map<string, RoleTotal>>();
	for (const row of rosters) {
		const role = ROLES.find((r) => r === row.role);
		if (!role) continue;
		const roles = byPlayer.get(row.player) ?? new Map<string, RoleTotal>();
		const total = roles.get(role) ?? {
			player: row.player,
			role,
			games: 0,
			ratings: 0,
			bonus: 0,
			best: 0,
		};
		total.games += row.games;
		total.best += row.best;
		total.bonus += placeBonus(places, row.team) * row.games;
		roles.set(role, total);
		byPlayer.set(row.player, roles);
	}
	for (const row of players) {
		const total = byPlayer.get(row.player)?.get(row.role);
		if (total) total.ratings += row.rating;
	}
	return byPlayer;
}

const points = (p: RoleTotal) => p.ratings + p.bonus;

function allProLine(p: RoleTotal) {
	const { player, role, games, best } = p;
	const score = tenths(points(p), games);
	let rating = tenths(p.ratings, games);
	// If truncating both parts lost a tenth, give it to the larger remainder.
	if ((p.ratings * 10) % games >= (p.bonus * 10) % games)
		rating = score - tenths(p.bonus, games);
	return { player, role, games, best, rating, bonus: score - rating, score };
}

function allProTeams(results: Results) {
	const totals = roleTotals(results);
	const starters: RoleTotal[] = [];
	const most = new Map<Role, number>();
	for (const roles of totals.values()) {
		let main: RoleTotal | undefined;
		// In a tie prefer the first role in lineup order.
		for (const role of ROLES) {
			const row = roles.get(role);
			if (!row) continue;
			most.set(role, max(most.get(role) ?? 0, row.games));
			if (row.games > (main?.games ?? 0)) main = row;
		}
		if (main) starters.push(main);
	}
	const ranked = ROLES.map((role) =>
		starters
			.filter((p) => p.role === role && 2 * p.games >= (most.get(role) ?? 0))
			.sort(
				(a, b) =>
					points(b) * a.games - points(a) * b.games ||
					b.best - a.best ||
					b.games - a.games ||
					byId(a.player, b.player),
			),
	);
	return [0, 1, 2].map((index) =>
		ranked.flatMap((list) => {
			const p = list[index];
			return p ? [allProLine(p)] : [];
		}),
	);
}

/** Only the last competition.stageFinished produces an honour, including
 * the projected final series MVP (null without a final). A league is one
 * competition a year, with its splits as stages. Ratings, bonuses and scores
 * use tenths for display only. */
export function yearAwards(graph: StageGraph, rows: AwardRows, year: number) {
	const forYear = <T extends { year: number; competition: string }>(
		all: readonly T[],
	) =>
		groupBy(
			all.filter((r) => r.year === year),
			(r) => r.competition,
		);
	const rosters = forYear(rows.rosters);
	const players = forYear(rows.players);
	const teams = forYear(rows.teams);
	const placings = forYear(rows.placings);
	const finished = new Map<string, Results>();
	const competitions = rows.honours
		.filter((h) => h.year === year)
		.sort((a, b) => byId(a.competition, b.competition))
		.map(({ competition, mvp: finalMvp }) => {
			const places = finalPlacings(
				graph,
				placings.get(competition) ?? [],
				year,
				competition,
			);
			const result = {
				rosters: rosters.get(competition) ?? [],
				players: players.get(competition) ?? [],
				places: new Map(
					places.map(({ team, from, to }) => [team, { from, to }]),
				),
			};
			finished.set(competition, result);
			const games = new Map(
				teams.get(competition)?.map((t) => [t.team, t.games]),
			);
			return { competition, mvp: competitionMvp(result, games), finalMvp };
		});
	const leagues = [...graph.leagues].sort().flatMap((league) => {
		const result = finished.get(league);
		return result ? [{ league, teams: allProTeams(result) }] : [];
	});
	return { year, competitions, leagues };
}
