import { ROLES, type Role } from "@rift-legends/contracts";
import type { StageGraph } from "../competition/stage-model";
import { mvpOf, type SummaryGame } from "../draft/summary";
import { idiv, max } from "../math/int";
import { finalPlacings, type Roster } from "./history";
import type { Projections } from "./projections";
import type { PlayerStats } from "./stat-rows";

type AwardRows = Pick<
	Projections,
	"honours" | "teams" | "rosters" | "players" | "placings"
>;

/** One game uses exactly the series result's winner and tie rules (#437). */
export function playerOfGame({ lines, winner }: SummaryGame) {
	return mvpOf([lines], winner);
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const tenths = (sum: number, games: number) => idiv(sum * 10, games);

function groupBy<T>(rows: readonly T[], key: (row: T) => string) {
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
	players: readonly PlayerStats[];
	places: Places;
}

function teamSample(
	rows: readonly Roster[],
	teamGames: ReadonlyMap<string, number>,
) {
	const samples = groupBy(rows, (r) => r.team);
	return [...samples]
		.map(([team, entries]) => ({
			team,
			games: entries.reduce((n, r) => n + r.games, 0),
			teamGames: teamGames.get(team) ?? 0,
		}))
		.filter((s) => s.teamGames > 0 && s.games * 2 >= s.teamGames)
		.sort((a, b) => b.games - a.games || byId(a.team, b.team))[0];
}

/** Combine all roles and champions. A transfer must qualify at a club on
 * its own. Show the qualifying club with the most appearances. */
function competitionMvp(
	{ rosters, players, places }: Results,
	teamGames: ReadonlyMap<string, number>,
) {
	const stats = groupBy(players, (p) => p.player);
	const candidates = [];
	for (const [player, entries] of groupBy(rosters, (r) => r.player)) {
		const sample = teamSample(entries, teamGames);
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
function roleTotals(results: readonly Results[]) {
	const byPlayer = new Map<string, Map<string, RoleTotal>>();
	for (const { rosters, players, places } of results) {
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

function allProTeams(results: readonly Results[]) {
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
 * the projected final series MVP (null without a final). Each league in
 * today's stage graph has its own id, with splits represented by stages.
 * Multiple competitions can also share one league in the same year.
 * Ratings, bonuses and scores use tenths for display only. */
export function yearAwards(
	graph: StageGraph,
	rows: AwardRows,
	year: number,
	leagueByCompetition?: ReadonlyMap<string, string>,
) {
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
	const groups = groupBy(
		[...graph.leagues].sort(),
		(id) => leagueByCompetition?.get(id) ?? id,
	);
	const leagues = [...groups]
		.sort(([a], [b]) => byId(a, b))
		.flatMap(([league, ids]) => {
			const results = ids.flatMap((id) => finished.get(id) ?? []);
			return results.length === ids.length
				? [{ league, teams: allProTeams(results) }]
				: [];
		});
	return { year, competitions, leagues };
}
