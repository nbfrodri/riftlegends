import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Observation } from "./attribute-stats.ts";
import { type Role, shrunkPercentile } from "./attributes.ts";
import { compare } from "./queries.ts";
import type { Lane, Team, TimelineGame } from "./timelines.ts";

/**
 * Lane pressure measured from the Riot timelines (plan 34, N20; #903): the
 * percentile in the role and league of the gold lead at 14:00 over the lane
 * opponent (0.6) and of the plates the team takes in the player's lane (0.4).
 * Only that percentile is published per player, never a game's figures.
 */

export interface LanePressureRow {
	league: string;
	role: Role;
	player: string;
	/** Games with a 14:00 frame. */
	games: number;
	/** Percentile in basis points, pulled towards the middle with few games. */
	bp: number;
}

export interface LanePressureFile {
	provenance: {
		source: "Leaguepedia";
		domain: "lol.fandom.com";
		licence: string;
		attribution: string;
		season: number;
	};
	players: LanePressureRow[];
}

const roles: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];
const goldWeight = 0.6;
const platesWeight = 0.4;
/** The jungler presses every lane; bot and support share the bot lane. */
const lanesOf: Record<Role, readonly Lane[]> = {
	top: ["top"],
	jungle: ["top", "mid", "bot"],
	mid: ["mid"],
	bot: ["bot"],
	support: ["bot"],
};

interface Totals {
	league: string;
	role: Role;
	player: string;
	games: number;
	gold: number;
	plates: number;
}

export function lanePressureRows(
	games: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): LanePressureRow[] {
	const known = new Map(
		snapshots.flatMap((snapshot) =>
			snapshot.games.map((game) => [game.id, { snapshot, game }] as const),
		),
	);
	const totals = new Map<string, Totals>();
	for (const { id, digest } of games) {
		const found = known.get(id);
		const gold = digest.gold14;
		if (!found || !gold) continue;
		const { snapshot, game } = found;
		for (const [sideIndex, side] of (["blue", "red"] as const).entries()) {
			const team = game.teams.find((entry) => entry.side === side)?.id;
			const taker: Team = side === "blue" ? 100 : 200;
			roles.forEach((role, index) => {
				const line = game.lines.find(
					(entry) => entry.team === team && entry.role === role,
				);
				const mine = gold[sideIndex * 5 + index];
				const theirs = gold[(1 - sideIndex) * 5 + index];
				if (!line || mine === undefined || theirs === undefined) return;
				const key = JSON.stringify([snapshot.league.id, role, line.player]);
				const entry = totals.get(key) ?? {
					league: snapshot.league.id,
					role,
					player: line.player,
					games: 0,
					gold: 0,
					plates: 0,
				};
				entry.games++;
				entry.gold += mine - theirs;
				entry.plates += digest.plates.filter(
					([lane, team]) => team === taker && lanesOf[role].includes(lane),
				).length;
				totals.set(key, entry);
			});
		}
	}

	const cohorts = new Map<string, Totals[]>();
	for (const entry of totals.values()) {
		const key = JSON.stringify([entry.league, entry.role]);
		cohorts.set(key, [...(cohorts.get(key) ?? []), entry]);
	}
	const observe = (entry: Totals, metric: "gold" | "plates"): Observation => ({
		samples: entry.games,
		value: entry[metric] / entry.games,
	});
	return [...totals.values()]
		.map((entry) => {
			const cohort =
				cohorts.get(JSON.stringify([entry.league, entry.role])) ?? [];
			const percentile = (metric: "gold" | "plates") =>
				shrunkPercentile(
					observe(entry, metric),
					cohort.map((peer) => observe(peer, metric)),
				);
			return {
				league: entry.league,
				role: entry.role,
				player: entry.player,
				games: entry.games,
				bp: Math.round(
					10_000 *
						(goldWeight * percentile("gold") +
							platesWeight * percentile("plates")),
				),
			};
		})
		.sort(
			(a, b) =>
				compare(a.league, b.league) ||
				roles.indexOf(a.role) - roles.indexOf(b.role) ||
				compare(a.player, b.player),
		);
}

/** One compact line per player keeps the diffs small. */
export function serializeLanePressure(file: LanePressureFile) {
	const rows = file.players.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"players": [\n${rows.join(",\n")}\n\t]\n}\n`;
}

const sameKeys = (value: object, keys: readonly string[]) =>
	Object.keys(value).sort().join() === [...keys].sort().join();

export function parseLanePressure(text: string): LanePressureFile {
	const body = JSON.parse(text) as LanePressureFile;
	const provenance = body?.provenance;
	if (
		!body ||
		!sameKeys(body, ["provenance", "players"]) ||
		!provenance ||
		!sameKeys(provenance, [
			"source",
			"domain",
			"licence",
			"attribution",
			"season",
		]) ||
		provenance.source !== "Leaguepedia" ||
		provenance.domain !== "lol.fandom.com" ||
		!Number.isSafeInteger(provenance.season) ||
		!Array.isArray(body.players)
	)
		throw new Error("Invalid lane pressure file");
	for (const row of body.players) {
		if (
			!row ||
			!sameKeys(row, ["league", "role", "player", "games", "bp"]) ||
			typeof row.league !== "string" ||
			typeof row.player !== "string" ||
			!roles.includes(row.role) ||
			!Number.isSafeInteger(row.games) ||
			row.games < 1 ||
			!Number.isSafeInteger(row.bp) ||
			row.bp < 0 ||
			row.bp > 10_000
		)
			throw new Error(`Invalid lane pressure row: ${JSON.stringify(row)}`);
	}
	return body;
}
