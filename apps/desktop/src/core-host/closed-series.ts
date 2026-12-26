import type { careerSessionQueries, QueryOf } from "@rift-legends/contracts";
import {
	closedSeriesMatch,
	closedSeriesSummary,
	readClosedSeries,
	type SeriesRecord,
	unknownSeries,
} from "@rift-legends/core";
import type { CareerStore } from "@rift-legends/persistence";
import type { OpenCareer } from "./career-views";
import type { HostResult } from "./host";

// The series of closed seasons (#1595): the core only has those of the season
// in play, so the host reads the one asked for from the career's file.

type SeriesQuery = Extract<
	QueryOf<typeof careerSessionQueries.kinds>,
	{ kind: "season.seriesSummary" | "season.matchView" }
>;

/**
 * The last record read of each career. Its screen asks for the result and for
 * every map, and the core plays a record again only once (#1776).
 */
const lastRead = new WeakMap<
	CareerStore,
	{ readonly key: string; readonly record: SeriesRecord }
>();

function recordOf(store: CareerStore, season: number, series: string) {
	const key = `${season}:${series}`;
	const last = lastRead.get(store);
	if (last?.key === key) return last.record;
	const row = store.closedSeries(season, series);
	if (row === undefined) return undefined;
	const record = readClosedSeries(row);
	lastRead.set(store, { key, record });
	return record;
}

/** The answer to `query` if it asks for a closed season; the core has the rest. */
export function closedSeries(
	{ session, store }: OpenCareer,
	{ kind, params }: SeriesQuery,
): HostResult | undefined {
	const { career } = session.state;
	const { season, series } = params;
	const playing = career?.season.season?.year;
	if (!career || !store || playing === undefined) return undefined;
	if (season === undefined || season >= playing) return undefined;
	const record = recordOf(store, season, series);
	if (!record) return { ok: false, error: unknownSeries(series).error };
	if (kind === "season.seriesSummary")
		return { ok: true, view: closedSeriesSummary(record) };
	const view = closedSeriesMatch(career.content, record, params);
	return "error" in view
		? { ok: false, error: view.error }
		: { ok: true, view };
}
