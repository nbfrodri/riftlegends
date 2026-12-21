import type { DatabaseSync } from "node:sqlite";
import {
	type CheckedCareer,
	checkSavedCareer,
	encodeFact,
	savedSeriesRecord,
} from "@rift-legends/contracts";
import {
	canReplaySeries,
	type Fact,
	gamesOf,
	parseCareer,
	recordedFact,
	replaySeries,
	type SavedCareer,
	SIM_VERSION,
} from "@rift-legends/core";
import { z } from "zod";
import { factOf } from "./rows";

// Each official series adds exactly one head-to-head win. A partial day
// can already have wins whose series rows will only be written at day end.
// Only inspect the pending rows if saveSeason wrote a day log. Never scan
// the unindexed facts or decode series on healthy opens.
export function mayNeedRepair(db: DatabaseSync) {
	return (
		db
			.prepare(`SELECT (SELECT count(*) FROM series) +
				CASE WHEN instr(CAST(state AS BLOB), CAST('"dayLog":{' AS BLOB))
				THEN coalesce(json_array_length(state, '$.season.dayLog.log.records."$map"'), 0)
				ELSE 0 END >
				(SELECT coalesce(sum(series_a + series_b), 0) FROM projections_head_to_head)
				AS missing FROM state
				WHERE (SELECT type FROM facts WHERE position = 0) = 'career.created'`)
			.get()?.missing === 1
	);
}

const versions = z.object({ sim: z.int(), content: z.int() });

// The ordinary save reader does not need the AI's inputs. Check them
// before using a file's fixture to start a simulation.
const inputs = z.object({
	seed: z.int(),
	fixture: z.object({
		id: z.string(),
		teams: savedSeriesRecord.shape.teams,
		round: z.int(),
		bestOf: z.literal([1, 3, 5]),
		priority: z.string(),
		priorityBy: z.literal("seed").exactOptional(),
		tiebreaker: z.boolean().exactOptional(),
	}),
	fearless: z.enum(["hard", "soft", "off"]),
	seriesStage: z.enum(["regular", "playoffs", "final", "international"]),
	timeline: z.never().exactOptional(),
	games: z.array(z.unknown()),
});

// seriesRecorded has no series id. Its slot is identified within a
// season by competition, stage, day and the ordered pair of teams.
const slot = (year: number, row: Record<string, unknown>) =>
	JSON.stringify([year, row.competition, row.stage, row.day, row.teams]);

function recordedSlots(db: DatabaseSync) {
	const positions = new Map<string, number>();
	const anchors = new Map<number, number>();
	let year = 0;
	const rows = db.prepare(`SELECT fact FROM facts WHERE type IN
		('season.created','competition.seriesRecorded') ORDER BY position`);
	for (const row of rows.iterate()) {
		const fact = factOf(row.fact);
		if (fact.type === "season.created") {
			year = z.int().parse(fact.year);
			anchors.set(year, fact.position);
		} else {
			const repair = fact.repair ? marker.parse(fact.repair) : undefined;
			positions.set(
				slot(repair?.year ?? year, fact),
				repair?.after ?? fact.position,
			);
		}
	}
	return { positions, anchors };
}

const marker = z.object({
	year: z.int(),
	after: z.int(),
	offset: z.int().positive(),
});

function replayBatch(
	content: CheckedCareer["content"],
	row: z.infer<typeof savedSeriesRecord>,
) {
	const input = inputs.parse(row);
	const played = replaySeries(content, input);
	if (
		!played.ok ||
		played.winner !== row.winner ||
		encodeFact(played.score) !== encodeFact(row.score) ||
		encodeFact(input.fixture.teams) !== encodeFact(row.teams) ||
		encodeFact(gamesOf(played.facts)) !== encodeFact(input.games)
	)
		throw new Error("The replay differs from the saved series");
	return [...played.facts, recordedFact(row, input.fixture, played)];
}

/** Recreate only complete lost AI batches, never a user's decisions. */
export function seriesRepairs(
	db: DatabaseSync,
	saved: SavedCareer & { position: number },
) {
	const parsed = parseCareer(saved);
	const checked = checkSavedCareer(parsed);
	const facts: Fact[] = [];
	const unavailable: string[] = [];
	const current = checked?.state.season.season?.year;
	if (
		!checked ||
		current === undefined ||
		checked.state.versions.sim > SIM_VERSION
	)
		return { facts, unavailable };
	const { positions, anchors } = recordedSlots(db);
	// Rows are read in play order. Closed seasons use <year>:<id> (#1429).
	for (const [id, value] of parsed.records) {
		const year = /^\d/.test(id) ? Number(id.slice(0, 4)) : current;
		const row = savedSeriesRecord.parse(value);
		const position = positions.get(slot(year, row));
		if (position !== undefined) {
			anchors.set(year, position);
			continue;
		}
		if (!canReplaySeries(checked.content, versions.parse(row.versions))) {
			unavailable.push(id);
			continue;
		}
		const after = anchors.get(year);
		if (after === undefined)
			throw new Error("Missing season for the saved series");
		const batch = replayBatch(checked.content, row);
		for (const [index, fact] of batch.entries())
			facts.push({
				...fact,
				position: saved.position + facts.length,
				repair: { year, after, offset: index + 1 },
			});
	}
	return { facts, unavailable };
}

function repairGroups(facts: Fact[]) {
	const groups = new Map<number, Fact[]>();
	for (const fact of facts) {
		if (!fact.repair) continue;
		const { after } = marker.parse(fact.repair);
		const group = groups.get(after) ?? [];
		group.push(fact);
		groups.set(after, group);
	}
	return groups;
}

/**
 * Repairs are appended on disk. Fold them after the preceding series of
 * their day, before later games, week boundaries and season changes. Only
 * the fold sees the positions the complete log would have had.
 */
export function inPlayOrder(facts: Fact[]) {
	if (!facts.some((fact) => fact.repair)) return facts;
	const groups = repairGroups(facts);
	const ordered: Fact[] = [];
	let shift = 0;
	for (const fact of facts) {
		if (fact.repair) {
			if (fact.type === "competition.seriesRecorded")
				shift -= marker.parse(fact.repair).offset;
			continue;
		}
		ordered.push({ ...fact, position: fact.position + shift });
		for (const added of groups.get(fact.position) ?? []) {
			const { offset } = marker.parse(added.repair);
			ordered.push({ ...added, position: fact.position + shift + offset });
			if (added.type === "competition.seriesRecorded") shift += offset;
		}
	}
	return ordered;
}
