import type { PickRecordsView } from "@rift-legends/contracts";
import { QueryRejection } from "../server/dispatcher";
import type { RunningSeason, SeasonSession } from "./handlers";
import { projectSchedule } from "./season-views";

interface Where {
	/** The series the record is for: it never counts itself. */
	readonly series: string;
	readonly competition: string;
	readonly stage: string;
}

/** The stages of the same split as `stage`; every stage when it has no split. */
function scopeOf(season: Pick<RunningSeason, "formats">, where: Where) {
	const stages =
		season.formats.find(({ id }) => id === where.competition)?.stages ?? [];
	const split = stages.find(({ id }) => id === where.stage)?.name?.split;
	return new Set(
		stages
			.filter((stage) => split === undefined || stage.name?.split === split)
			.map(({ id }) => id),
	);
}

const byKey = <T>(rows: Map<string, T>) =>
	[...rows]
		.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
		.map(([, row]) => row);

/**
 * Games won and lost by each champion, and by each player with it, in the
 * series played before `where.series` in its competition (#763).
 */
export function pickRecordsOf(
	season: Pick<RunningSeason, "formats" | "records">,
	where: Where,
): PickRecordsView {
	const stages = scopeOf(season, where);
	const champions = new Map<string, PickRecordsView["champions"][number]>();
	const players = new Map<string, PickRecordsView["players"][number]>();
	for (const record of season.records.values()) {
		if (
			record.id === where.series ||
			record.competition !== where.competition ||
			!stages.has(record.stage)
		)
			continue;
		for (const { winner, lines } of record.games)
			for (const { team, player, champion } of lines) {
				const result = team === winner ? "won" : "lost";
				const own = champions.get(champion) ?? { champion, won: 0, lost: 0 };
				own[result] += 1;
				champions.set(champion, own);
				// The NUL byte cannot appear in an id, so the key is unambiguous.
				const key = `${player}\u0000${champion}`;
				const line = players.get(key) ?? { player, champion, won: 0, lost: 0 };
				line[result] += 1;
				players.set(key, line);
			}
	}
	return { champions: byKey(champions), players: byKey(players) };
}

/** The `competition.pickRecords` query, by the schedule id of a series. */
export function pickRecords(
	state: SeasonSession,
	{ series }: { series: string },
) {
	const season = state.season;
	const slot =
		season && projectSchedule(season).find(({ id }) => id === series);
	if (!season || !slot)
		return new QueryRejection({ code: "unknown-series", params: { series } });
	return pickRecordsOf(season, {
		series,
		competition: slot.competition,
		stage: slot.stage,
	});
}
