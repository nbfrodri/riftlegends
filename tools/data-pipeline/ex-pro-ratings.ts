import {
	cohortProfiles,
	playerLevel,
	type Role,
	withLeaguePoints,
} from "./attributes.ts";
import type { CargoRow } from "./client.ts";
import { roleCohort } from "./legend-prime.ts";
import { groupBy, key, roleOf } from "./normalization.ts";

// Plan 53, R3: the attributes of a past year with the recipes of J1, inside
// that league and that year.

const sum = (rows: readonly CargoRow[], field: string) =>
	rows.reduce((total, row) => total + Number(row[field] || 0), 0);

/** Fields that Leaguepedia fills in only some games of a year (plan 53, §3.1). */
const partialFields = ["Gold", "Damage", "Vision"];

/**
 * The rows of a player with each partial field brought to all their games, at
 * the rate of those that have it. With fewer than half of the games it says
 * too little: the field stays empty and what depends on it is estimated.
 */
export function completeFields(rows: readonly CargoRow[]): CargoRow[] {
	const games = sum(rows, "Games");
	const rates = partialFields.map((field) => {
		const known = sum(rows, `${field}Games`);
		const total = sum(rows, field);
		return [field, total && known * 2 >= games ? total / known : 0] as const;
	});
	return rows.map((row) => ({
		...row,
		...Object.fromEntries(
			rates.map(([field, rate]) => [
				field,
				rate ? String(rate * Number(row.Games)) : "",
			]),
		),
	}));
}

const totalled = ["Games", "K", "D", "A", "CS", "Gold"];

/** A player's season in a role, from the rows of each team and result. */
function seasonRow(rows: readonly CargoRow[]): CargoRow {
	return {
		...rows[0],
		...Object.fromEntries(
			totalled.map((field) => [field, String(sum(rows, field) || "")]),
		),
	};
}

const roleNames = ["Top", "Jungle", "Mid", "Bot", "Support"];

/** One league and year, ready to rate its players. */
export function leagueSeason(rows: readonly CargoRow[]) {
	const stats = Array.from(
		groupBy(rows, (row) => row.Link ?? "").values(),
		completeFields,
	).flat();
	const seasons = Array.from(
		groupBy(stats, (row) => key(row.Link ?? "", row.Role ?? "")).values(),
		seasonRow,
	);
	const cohorts = new Map(
		roleNames.flatMap((name) => {
			const role = roleOf(name);
			return role ? [[role, roleCohort(seasons, stats, name)] as const] : [];
		}),
	);
	const profileOf = cohortProfiles(cohorts);
	return {
		profileOf,
		/** The player with most games in each role of each team. */
		starters() {
			const slots = groupBy(
				stats.filter((row) => row.Link && row.Team && roleOf(row.Role ?? "")),
				(row) => key(row.Team ?? "", row.Role ?? ""),
			);
			return Array.from(slots.values(), (slot) => {
				const [player] = byGames(slot, (row) => row.Link ?? "");
				return { player: player ?? "", role: roleOf(slot[0]?.Role ?? "") };
			}).flatMap(({ player, role }) => (role ? [{ player, role }] : []));
		},
		rate(player: string, role: Role, points: number, career: number) {
			const profile = withLeaguePoints(profileOf(player, role), points, career);
			return {
				...profile,
				level: playerLevel(profile.attributes, role, career),
			};
		},
	};
}

/** The values of `of`, those with most games first; ties by name. */
export function byGames(
	rows: readonly CargoRow[],
	of: (row: CargoRow) => string,
) {
	return Array.from(
		groupBy(rows, of),
		([value, own]) => [value, sum(own, "Games")] as const,
	)
		.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
		.map(([value]) => value);
}
