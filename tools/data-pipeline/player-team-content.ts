import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { attributeProfiles, playerLevel, type Role } from "./attributes.ts";
import { careerStrength, type Season } from "./career.ts";
import { byGames, pool, rolePools } from "./champion-pool.ts";
import { fieldingOrder } from "./club-starters.ts";
import { coachStyles } from "./coach-style.ts";
import type { LanePressureRow } from "./lane-pressure.ts";
import {
	type LeagueMemberExceptions,
	leagueMemberExceptions,
	leagueTeamIds,
} from "./league-members.ts";
import { eloOf, leagueRating } from "./league-strength.ts";
import { groupBy } from "./normalization.ts";
import { nick, uniqueHandles } from "./player-handles.ts";
import { compare } from "./queries.ts";
import { seasonOf } from "./season.ts";
import { type GamesByRole, secondaryRoles } from "./secondary-roles.ts";

type Game = RealSnapshot["games"][number];
type Team = RealSnapshot["teams"][number];

const roles: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
// On a tie the shotcaller is the player who usually calls the plays.
const leaderOrder: readonly Role[] = ["mid", "jungle", "support", "top", "bot"];

function coachOf(snapshot: RealSnapshot, team: string) {
	const starts = new Map(
		snapshot.tournaments.map((row) => [row.id, row.startsOn ?? ""]),
	);
	const rosters = snapshot.rosters
		.filter((roster) => roster.team === team && roster.coaches.length)
		.sort(
			(a, b) =>
				compare(
					starts.get(b.tournament) ?? "",
					starts.get(a.tournament) ?? "",
				) || compare(a.tournament, b.tournament),
		);
	const coaches = [...(rosters[0]?.coaches ?? [])].sort((a, b) =>
		compare(a.id, b.id),
	);
	return coaches.find((row) => /head/i.test(row.role)) ?? coaches[0];
}

function together(games: readonly Game[]) {
	const counts = new Map<string, number>();
	for (const game of games) {
		for (const lines of groupBy(game.lines, (line) => line.team).values()) {
			const ids = lines.map((line) => line.player).sort(compare);
			for (const [i, a] of ids.entries()) {
				for (const b of ids.slice(i + 1)) {
					const pair = JSON.stringify([a, b]);
					counts.set(pair, (counts.get(pair) ?? 0) + 1);
				}
			}
		}
	}
	return (a: string, b: string) =>
		counts.get(JSON.stringify([a, b].sort(compare))) ?? 0;
}

interface Starter {
	row: {
		id: string;
		role: Role;
		leader: boolean;
		attributes: { shotcalling: number };
	};
}

/** The role a team's latest roster with one gives a player. */
function rosterRoles(snapshot: RealSnapshot) {
	const starts = new Map(
		snapshot.tournaments.map((row) => [row.id, row.startsOn ?? ""]),
	);
	const rosters = [...snapshot.rosters].sort(
		(a, b) =>
			compare(starts.get(b.tournament) ?? "", starts.get(a.tournament) ?? "") ||
			compare(a.tournament, b.tournament),
	);
	return (team: string, player: string) =>
		rosters
			.filter((roster) => roster.team === team)
			.flatMap((roster) => roster.players)
			.find((row) => row.id === player && row.role)?.role;
}

/** A played league never fields an invented player. */
function requireEveryRole(
	team: Team,
	roster: readonly { row: { role: Role } }[],
) {
	for (const role of roles)
		if (!roster.some((member) => member.row.role === role))
			throw new Error(
				`${team.name} (${team.id}) has no ${role}: the snapshot must name a real one, never an invented player`,
			);
}

/** The starter with the best shotcalling calls the plays; ties by role. */
function markLeader(starters: readonly Starter[]) {
	const leader = starters.reduce<Starter | undefined>(
		(best, member) =>
			!best ||
			member.row.attributes.shotcalling > best.row.attributes.shotcalling ||
			(member.row.attributes.shotcalling === best.row.attributes.shotcalling &&
				leaderOrder.indexOf(member.row.role) <
					leaderOrder.indexOf(best.row.role))
				? member
				: best,
		undefined,
	);
	if (leader) leader.row.leader = true;
}

/** The chemistry of two starters; an empty role (second divisions) has none. */
function linker(
	starters: readonly Starter[],
	gamesTogether: (a: string, b: string) => number,
) {
	const starter = (role: Role) =>
		starters.find((member) => member.row.role === role)?.row.id;
	return (a: Role, b: Role) => {
		const first = starter(a);
		const second = starter(b);
		if (!first || !second) return [];
		const games = gamesTogether(first, second);
		return [
			{
				a: first,
				b: second,
				value: Math.round(40 + (40 * games) / (games + 20)),
			},
		];
	};
}

export type CareerHistory = ReadonlyMap<string, readonly Season[]>;

/** What every league of a content build shares. */
export interface LeagueBuild {
	careers: CareerHistory;
	season: number;
	exceptions: LeagueMemberExceptions;
	lanePressure: readonly LanePressureRow[];
	/**
	 * A top league is played, so a team without a real player in a role is an
	 * error. A second division is not played yet: its roster stays as it is.
	 */
	fullRosters: boolean;
	/** League points by league id, over those of `league-strength.ts`. */
	points?: ReadonlyMap<string, number>;
}

function build(
	snapshot: RealSnapshot,
	{
		careers,
		season,
		exceptions,
		lanePressure,
		fullRosters,
		points,
	}: LeagueBuild,
) {
	const inLeague = leagueTeamIds(snapshot, exceptions);
	const profileOf = attributeProfiles(
		snapshot,
		lanePressure,
		points?.get(snapshot.league.id),
	);
	const styleOf = coachStyles(snapshot.games);
	const pools = rolePools(snapshot.games);
	const gamesTogether = together(snapshot.games);
	const rolesByPlayer = groupBy(
		snapshot.games.flatMap((game) => game.lines.filter((line) => line.role)),
		(line) => line.player,
	);
	const gamesBy = groupBy(
		snapshot.games.flatMap((game) => game.lines),
		(line) => line.player,
	);

	const make = (
		id: string,
		team: string,
		role: Role,
		extra: { handle: string; sub: boolean },
	) => {
		const lines = (gamesBy.get(id) ?? []).filter((line) => line.role === role);
		const champions = [
			...groupBy(
				lines.flatMap((line) => line.champion ?? []),
				(c) => c,
			),
		]
			.map(([champion, rows]): [string, number] => [champion, rows.length])
			.sort(byGames);
		const career = careerStrength(careers.get(id) ?? [], season);
		const { attributes, estimated } = profileOf(id, role, career);
		const level = playerLevel(attributes, role, career);
		return {
			row: {
				id,
				team,
				role,
				handle: nick(extra.handle),
				sub: extra.sub,
				...(estimated.length ? { estimated } : {}),
				level,
				...pool(champions, pools(role)),
				attributes,
				leader: false,
			},
		};
	};

	const rosterRole = rosterRoles(snapshot);
	const members = snapshot.seasonPlayers.flatMap((player) => {
		if (!inLeague.has(player.team)) return [];
		const seen = [
			...groupBy(rolesByPlayer.get(player.id) ?? [], (line) => line.role ?? ""),
		].sort((a, b) => b[1].length - a[1].length || compare(a[0], b[0]))[0]?.[0];
		const role =
			player.role ??
			roles.find((r) => r === seen) ??
			rosterRole(player.team, player.id);
		if (!role)
			throw new Error(
				`${player.name} (${player.id}, ${player.team}) has no role in the snapshot: never dropped, never invented`,
			);
		return [
			{
				team: player.team,
				...make(player.id, player.team, role, {
					handle: player.name,
					sub: player.sub,
				}),
			},
		];
	});

	const playoffs = new Set(
		snapshot.tournaments
			.filter((tournament) => /playoff/i.test(tournament.name))
			.map((tournament) => tournament.id),
	);
	const games = (id: string) =>
		snapshot.games.filter((game) => game.teams.some((t) => t.id === id));
	const teams = snapshot.teams
		.filter((team) => inLeague.has(team.id))
		.map((team: Team) => {
			const played = games(team.id);
			const roster = members.filter((member) => member.team === team.id);
			if (fullRosters) requireEveryRole(team, roster);
			const inOrder = fieldingOrder(played, team.id);
			roster.sort(
				(a, b) =>
					roles.indexOf(a.row.role) - roles.indexOf(b.row.role) ||
					inOrder(a.row, b.row),
			);
			// The first of a role is its only starter, whom the core fields.
			const starters = roles.flatMap(
				(role) => roster.find((member) => member.row.role === role) ?? [],
			);
			for (const member of roster) member.row.sub = !starters.includes(member);
			markLeader(starters);
			const link = linker(starters, gamesTogether);
			const coach = coachOf(snapshot, team.id);
			// Elo-like rating: league prior plus the smoothed win rate (12 prior
			// games at 50 %, playoff games count double), rounded to whole points.
			const weight = (game: Game) => (playoffs.has(game.tournament) ? 2 : 1);
			const total = played.reduce((sum, game) => sum + weight(game), 0);
			const won = played
				.filter((game) => game.winner === team.id)
				.reduce((sum, game) => sum + weight(game), 0);
			const rating = Math.round(
				(leagueRating[snapshot.league.id] ?? 0) +
					eloOf((won + 6) / (total + 12)),
			);
			return {
				players: roster.map((member) => member.row),
				team: {
					id: team.id,
					name: team.name,
					...(team.short ? { short: team.short } : {}),
					league: team.league,
					...(team.logo ? { logo: team.logo } : {}),
					seed: 0,
					rating,
					coach: {
						name: coach?.name ?? "—",
						personality: coach
							? styleOf(team.id)
							: ("balanced" as ReturnType<typeof styleOf>),
						rating: 25,
					},
					chemistry: [
						...link("top", "jungle"),
						...link("mid", "jungle"),
						...link("bot", "support"),
					],
					strategy: {
						tempo: "balanced",
						objectives: "balanced",
						risk: "balanced",
					} as const,
					adaptation: 50,
				},
			};
		});
	return teams;
}

/**
 * The teams of these leagues with their players, best rating first. Ids must
 * be unique across them and against `reserved` (the top content).
 */
export function ratedTeams(
	snapshots: readonly RealSnapshot[],
	options: LeagueBuild,
	reserved: ReadonlySet<string> = new Set(),
) {
	const built = snapshots.flatMap((snapshot) => build(snapshot, options));
	const ids = new Set(reserved);
	for (const { team, players } of built) {
		for (const id of [team.id, ...players.map((p) => p.id)]) {
			if (ids.has(id)) throw new Error(`Duplicate id across leagues: ${id}`);
			ids.add(id);
		}
	}
	// One global order: league prior + smoothed win rate as an Elo-like rating.
	return built.sort(
		(a, b) => b.team.rating - a.team.rating || compare(a.team.id, b.team.id),
	);
}

type RatedTeam = ReturnType<typeof ratedTeams>[number];

/**
 * Seeds from `firstSeed` in rating order, with handles unique among these
 * players and against `reservedHandles` (lower case).
 */
export function seededContent(
	built: readonly RatedTeam[],
	{
		firstSeed = 1,
		nationalities = new Map(),
		birthDates = new Map(),
		reservedHandles = new Set(),
	}: {
		firstSeed?: number;
		nationalities?: ReadonlyMap<string, string>;
		birthDates?: ReadonlyMap<string, string>;
		reservedHandles?: ReadonlySet<string>;
	} = {},
) {
	const teams = built.map(({ team }, index) => ({
		...team,
		seed: firstSeed + index,
	}));
	const players = uniqueHandles(
		built.flatMap(({ players: rows }) =>
			rows.map((row) => {
				const nationality = nationalities.get(row.id);
				const birthDate = birthDates.get(row.id);
				return {
					...row,
					...(nationality && { nationality }),
					...(birthDate && { birthDate }),
				};
			}),
		),
		new Map(teams.map((team) => [team.id, team.short ?? team.id])),
		reservedHandles,
	);
	return { players, teams };
}

/** Games of each player by position in the season of these snapshots. */
function positionGames(snapshots: readonly RealSnapshot[]) {
	const counts = new Map<string, GamesByRole>();
	for (const { games } of snapshots)
		for (const { player, role } of games.flatMap(({ lines }) => lines)) {
			if (!role) continue;
			const own = counts.get(player) ?? {};
			own[role] = (own[role] ?? 0) + 1;
			counts.set(player, own);
		}
	return counts;
}

export function buildPlayerTeamContent(
	snapshots: readonly RealSnapshot[],
	careers: CareerHistory = new Map(),
	nationalities: ReadonlyMap<string, string> = new Map(),
	exceptions: LeagueMemberExceptions = leagueMemberExceptions,
	birthDates: ReadonlyMap<string, string> = new Map(),
	lanePressure: readonly LanePressureRow[] = [],
) {
	const season = seasonOf(snapshots);
	const built =
		season === undefined
			? []
			: ratedTeams(snapshots, {
					careers,
					season,
					exceptions,
					lanePressure,
					fullRosters: true,
				});
	const { players: rows, teams } = seededContent(built, {
		nationalities,
		birthDates,
	});
	const seasonGames = positionGames(snapshots);
	const players = rows.map((row) => {
		const secondary = secondaryRoles({
			main: row.role,
			seasons: careers.get(row.id) ?? [],
			thisSeason: seasonGames.get(row.id) ?? {},
			current: season ?? 0,
		});
		return { ...row, ...(secondary.length ? { roles: secondary } : {}) };
	});
	const firstSnapshot = snapshots[0];
	return {
		players,
		teams,
		provenance: {
			source: firstSnapshot?.provenance.source ?? "Leaguepedia",
			licence: firstSnapshot?.provenance.licence ?? "",
			attribution: firstSnapshot?.provenance.attribution ?? "",
			leagues: snapshots
				.map((s) => ({
					id: s.league.id,
					retrievedAt:
						s.provenance.queries
							.map((q) => q.retrievedAt)
							.sort(compare)
							.at(-1) ?? "",
				}))
				.sort((a, b) => compare(a.id, b.id)),
		},
	};
}
