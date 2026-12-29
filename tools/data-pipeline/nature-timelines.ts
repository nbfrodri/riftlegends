import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import type { Role } from "./attributes.ts";
import {
	meanLeans,
	roleLeagueMeans,
	type ScoreboardRow,
	scoreboardRows,
} from "./nature-stats.ts";
import { groupBy } from "./normalization.ts";
import { compare } from "./queries.ts";
import { roles, teamOf } from "./timeline-stats.ts";
import type { TimelineGame } from "./timelines.ts";

/**
 * The 14:00 terms of the natures (plan 40 §3) from the Riot timelines: the
 * share of the team's gold and the deaths before 14:00, each over the mean of
 * the role and league, and the death share of the games the player was behind
 * their lane opponent in gold at 14:00. Only per-player aggregates are
 * published, never a game. LPL has no timelines.
 */

interface EarlyTotals {
	earlyKills: number;
	earlyAssists: number;
	earlyTeamKills: number;
}

export interface NatureTimelineRow extends EarlyTotals {
	role: Role;
	player: string;
	/** Games with a 14:00 frame. */
	games: number;
	/** Share of the team's gold at 14:00 over the role's mean, in basis points. */
	gold14Lean?: number;
	/** Deaths before 14:00 over the role's mean, in hundredths. */
	earlyDeathLean?: number;
	/** Games behind the lane opponent in gold at 14:00. */
	behindGames: number;
	/** Death share in those games over the role's mean of all games, in basis points. */
	behindDeathLean?: number;
}

export interface NatureTimelinesFile {
	provenance: {
		source: "Leaguepedia";
		domain: "lol.fandom.com";
		licence: string;
		attribution: string;
		season: number;
	};
	players: NatureTimelineRow[];
}

const TIMELINE = ["gold14Share", "earlyDeaths"] as const;
const fourteen = 14 * 60;

interface TimelineRow extends EarlyTotals {
	readonly league: string;
	readonly role: Role;
	readonly player: string;
	readonly behind: boolean;
	readonly line: ScoreboardRow;
	readonly metrics: Record<(typeof TIMELINE)[number], number>;
}

function timelineRows(
	games: readonly TimelineGame[],
	lines: ReadonlyMap<string, ScoreboardRow>,
	snapshots: readonly RealSnapshot[],
): TimelineRow[] {
	const known = new Map(
		snapshots.flatMap(({ games: played }) =>
			played.map((game) => [game.id, game] as const),
		),
	);
	return games.flatMap(({ id, digest }) => {
		const game = known.get(id);
		const gold = digest.gold14;
		if (!game || !gold) return [];
		return (["blue", "red"] as const).flatMap((side, sideIndex) => {
			const team = game.teams.find((entry) => entry.side === side)?.id;
			const kills = digest.kills.filter(
				([second, , killer]) =>
					second < fourteen &&
					killer > 0 &&
					teamOf(killer) === (side === "blue" ? 100 : 200),
			);
			const teamGold = gold
				.slice(sideIndex * 5, sideIndex * 5 + 5)
				.reduce((sum, value) => sum + value, 0);
			return roles.flatMap((role, index) => {
				const player = game.lines.find(
					(entry) => entry.team === team && entry.role === role,
				)?.player;
				const line = lines.get(`${id}\u0000${player}`);
				const pid = sideIndex * 5 + index + 1;
				const mine = gold[pid - 1] ?? 0;
				const theirs = gold[(1 - sideIndex) * 5 + index] ?? 0;
				if (!line || !teamGold) return [];
				return [
					{
						league: line.league,
						role,
						player: line.player,
						earlyKills: kills.filter(([, , killer]) => killer === pid).length,
						earlyAssists: kills.filter(([, , , assists]) =>
							assists.includes(pid),
						).length,
						earlyTeamKills: kills.length,
						behind: mine < theirs,
						line,
						metrics: {
							gold14Share: mine / teamGold,
							earlyDeaths: digest.deaths.filter(
								([second, who]) => who === pid && second < fourteen,
							).length,
						},
					},
				];
			});
		});
	});
}

/** One row per player and role with a 14:00 frame, sorted by role and player. */
export function natureTimelineRows(
	games: readonly TimelineGame[],
	snapshots: readonly RealSnapshot[],
): NatureTimelineRow[] {
	const scoreboard = scoreboardRows(snapshots, new Map());
	const deathMean = roleLeagueMeans(scoreboard, ["deathShare"]);
	const rows = timelineRows(
		games,
		new Map(scoreboard.map((row) => [`${row.game}\u0000${row.player}`, row])),
		snapshots,
	);
	const meanOf = roleLeagueMeans(rows, TIMELINE);
	return Array.from(
		groupBy(rows, (row) => `${row.player}\u0000${row.role}`).values(),
		(group): NatureTimelineRow => {
			const [{ role, player }] = group as [TimelineRow, ...TimelineRow[]];
			const leans = meanLeans(group, TIMELINE, meanOf);
			const behind = group.flatMap(({ behind: wasBehind, line }) => {
				const share = line.metrics.deathShare;
				const center = deathMean(line.role, line.league, "deathShare");
				return wasBehind && share !== undefined && center !== undefined
					? share - center
					: [];
			});
			const behindLean = behind.length
				? behind.reduce((sum, value) => sum + value, 0) / behind.length
				: undefined;
			return {
				role,
				player,
				games: group.length,
				earlyKills: group.reduce((sum, row) => sum + row.earlyKills, 0),
				earlyAssists: group.reduce((sum, row) => sum + row.earlyAssists, 0),
				earlyTeamKills: group.reduce((sum, row) => sum + row.earlyTeamKills, 0),
				...(leans.gold14Share !== undefined && {
					gold14Lean: Math.round(10_000 * leans.gold14Share),
				}),
				...(leans.earlyDeaths !== undefined && {
					earlyDeathLean: Math.round(100 * leans.earlyDeaths),
				}),
				behindGames: behind.length,
				...(behindLean !== undefined && {
					behindDeathLean: Math.round(10_000 * behindLean),
				}),
			};
		},
	).sort(
		(a, b) =>
			roles.indexOf(a.role) - roles.indexOf(b.role) ||
			compare(a.player, b.player),
	);
}

/** One compact line per player keeps the diffs small. */
export function serializeNatureTimelines(file: NatureTimelinesFile) {
	const rows = file.players.map((row) => `\t\t${JSON.stringify(row)}`);
	return `{\n\t"provenance": ${JSON.stringify(file.provenance)},\n\t"players": [\n${rows.join(",\n")}\n\t]\n}\n`;
}

const optionalInt = (value: unknown) =>
	value === undefined || Number.isSafeInteger(value);

function validEarlyTotals(row: EarlyTotals) {
	return (
		[row.earlyKills, row.earlyAssists, row.earlyTeamKills].every(
			(value) => Number.isSafeInteger(value) && value >= 0,
		) && row.earlyKills + row.earlyAssists <= row.earlyTeamKills
	);
}

export function parseNatureTimelines(text: string): NatureTimelinesFile {
	const body = JSON.parse(text) as NatureTimelinesFile;
	const provenance = body?.provenance;
	if (
		provenance?.source !== "Leaguepedia" ||
		provenance.domain !== "lol.fandom.com" ||
		!Number.isSafeInteger(provenance.season) ||
		!Array.isArray(body.players)
	)
		throw new Error("Invalid nature timelines file");
	for (const row of body.players) {
		if (
			typeof row?.player !== "string" ||
			!roles.includes(row.role) ||
			!Number.isSafeInteger(row.games) ||
			!validEarlyTotals(row) ||
			!Number.isSafeInteger(row.behindGames) ||
			!optionalInt(row.gold14Lean) ||
			!optionalInt(row.earlyDeathLean) ||
			!optionalInt(row.behindDeathLean)
		)
			throw new Error(`Invalid nature timelines row: ${JSON.stringify(row)}`);
	}
	return body;
}
