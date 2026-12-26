import { metrics, type Observation } from "./attribute-stats.ts";
import { playerLevel, type RoleCohort, rankedProfiles } from "./attributes.ts";
import type { CargoRow } from "./client.ts";
import { leagueOffset } from "./league-strength.ts";
import { leagueId } from "./legends.ts";
import { groupBy, key, roleOf } from "./normalization.ts";
import { compare } from "./queries.ts";

const sum = (rows: CargoRow[], field: string) =>
	rows.reduce((n, r) => n + Number(r[field] || 0), 0);
const teamKey = (r: CargoRow) =>
	key(r.Team ?? "", r.Won ?? "", r.Playoffs ?? "");
export const picksOf = (row: CargoRow) =>
	row.Picks?.split(",").filter(Boolean) ?? [];

// Reconstruct team damage from the five slots in each team/result group.
// A substitute gets the team average over their own number of games.
function damagePerGame(rows: CargoRow[]) {
	return new Map(
		Array.from(groupBy(rows, teamKey), ([k, team]) => [
			k,
			(sum(team, "Damage") * 5) / sum(team, "Games"),
		]),
	);
}

function describeSeason(
	base: CargoRow,
	rows: CargoRow[],
	damage: Map<string, number>,
) {
	const games = Number(base.Games);
	const sample = sum(rows, "Games");
	const minutes = sum(rows, "Minutes");
	// The cached career totals may include qualifiers. Use rates, not sums
	// across samples of different lengths.
	const rate = (field: string) =>
		base[field] && minutes
			? (Number(base[field]) * sample) / games / minutes
			: undefined;
	const totalRate = (field: string) =>
		minutes && rows.some((r) => r[field])
			? sum(rows, field) / minutes
			: undefined;
	const teamDamage = rows.reduce(
		(n, r) => n + Number(r.Games) * (damage.get(teamKey(r)) ?? 0),
		0,
	);
	const kills = sum(rows, "TeamKills");
	const values = {
		cs: rate("CS"),
		gold: rate("Gold"),
		kills: rate("K"),
		assists: rate("A"),
		deaths: rate("D"),
		vision: totalRate("Vision"),
		damage: totalRate("Damage"),
		share: teamDamage ? sum(rows, "Damage") / teamDamage : undefined,
		kp: kills
			? ((Number(base.K) + Number(base.A)) * sample) / games / kills
			: undefined,
	};
	const stats: Record<string, Observation> = {};
	for (const [name, measure] of Object.entries(metrics)) {
		const value = measure(values);
		if (value !== undefined && Number.isFinite(value))
			stats[name] = { samples: sample, value: Math.round(value * 10000) };
	}
	const picks = rows.flatMap(picksOf);
	const squared = Array.from(groupBy(picks, (x) => x).values()).reduce(
		(n, list) => n + list.length ** 2,
		0,
	);
	if (picks.length)
		stats.spread = {
			samples: picks.length,
			value: Math.round((1 - squared / picks.length ** 2) * 10000),
		};
	let balance = 0,
		weight = 0;
	for (const row of rows) {
		const n = Number(row.Games) * (row.Playoffs === "1" ? 2 : 1);
		balance += row.Won === "Yes" ? n : -n;
		weight += n;
	}
	return { games, stats, result: balance / (weight + 12) };
}

const byLink = (rows: CargoRow[], role: string | null | undefined) =>
	groupBy(
		rows.filter((r) => r.Role === role),
		(r) => r.Link ?? "",
	);

/** What each player of a role did in one league and year. */
export function roleCohort(
	base: CargoRow[],
	stats: CargoRow[],
	role: string,
): RoleCohort {
	const damage = damagePerGame(stats);
	const groups = byLink(stats, role);
	const cohort: RoleCohort = new Map();
	for (const peer of base) {
		const lines = peer.Role === role && groups.get(peer.Link ?? "");
		if (lines && peer.Link)
			cohort.set(peer.Link, describeSeason(peer, lines, damage));
	}
	return cohort;
}

export function rateSeason(
	base: CargoRow[],
	stats: CargoRow[],
	id: string,
	year: number,
	career: number,
) {
	const top = base.filter(
		(r) => Number(r.Year) === year && leagueId(r.League ?? "", year),
	);
	const own = top
		.filter((r) => r.Link === id)
		.sort(
			(a, b) =>
				Number(b.Games) - Number(a.Games) ||
				compare(a.Role ?? "", b.Role ?? ""),
		);
	const main = own[0];
	const role = roleOf(main?.Role ?? "");
	const league = leagueId(main?.League ?? "", year);
	if (!main || !role || !league) return undefined;
	const rows = stats.filter(
		(r) => Number(r.Year) === year && r.League === main.League,
	);
	const groups = byLink(rows, main.Role);
	const cohort = roleCohort(
		top.filter((r) => r.League === main.League),
		rows,
		main.Role ?? "",
	);
	if (!cohort.has(id))
		throw new Error(`Missing aggregates for ${id} in ${year}`);
	const profile = rankedProfiles(
		new Map([[role, cohort]]),
		leagueOffset[league] ?? 0,
	)(id, role, career);
	const teams = groupBy(groups.get(id) ?? [], (row) => row.Team ?? "");
	const team = [...teams].sort(
		(a, b) => sum(b[1], "Games") - sum(a[1], "Games") || compare(a[0], b[0]),
	)[0]?.[0];
	return {
		...profile,
		level: playerLevel(profile.attributes, role, career),
		role,
		league,
		team,
		year,
		games: sum(own, "Games"),
	};
}
