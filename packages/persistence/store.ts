import { existsSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { type CareerLabel, encodeFact } from "@rift-legends/contracts";
import type {
	Fact,
	FinalRecord,
	HistoryRows,
	MailFile,
	NewsFile,
	PastRows,
	PlayerSums,
	Projections,
	SeasonDay,
	SeriesRow,
	Session,
	TeamSums,
} from "@rift-legends/core";
import { z } from "zod";
import { closedSeasonDigests, readChecked, writeChecked } from "./checked";
import {
	readMoves,
	readRecordRows,
	readTitles,
	recordRowsSince,
} from "./history";
import {
	type HistoryOf,
	readFinalSeries,
	readHistoryRows,
} from "./history-reads";
import {
	readFactsAt,
	readMailRows,
	readMailThreads,
	readWeekStart,
} from "./mail";
import { type LogStart, readFactOfYear, readFactsSince } from "./market-log";
import {
	readLastSeries,
	readNewsGames,
	readNewsRows,
	readNewsTransfers,
	readWeeks,
	readYearSeries,
} from "./news";
import { readPast } from "./past";
import {
	readHeadToHead,
	readManagerRows,
	readManagers,
	readPlayerStats,
	readTrajectoryRows,
} from "./projection-reads";
import { createProjections, project, syncProjections } from "./projections";
import {
	type RankingWindow,
	readHomeRanking,
	readRankingSeries,
	readRankingStandings,
	readRankingWeeks,
} from "./ranking";
import {
	CareerUnreadable,
	factAt,
	factOf,
	position as positionRow,
	readSaved,
} from "./rows";
import {
	MIGRATIONS,
	type Migration,
	SCHEMA_V1,
	schemaVersionOf,
} from "./schema";
import { readStatSums, readTeamSums, type StatFilter } from "./season-stats";
import { transaction } from "./transaction";

export { CareerUnreadable } from "./rows";

/** The last applied command, kept to answer a retry after reopening. */
type LastCommand = NonNullable<Session<unknown>["last"]>;

export interface CareerMeta {
	readonly gameVersion: string;
	readonly contentVersion: number;
	readonly simVersion: number;
}

/** What one accepted command leaves on disk. */
export interface CommandRecord {
	/** Position the next fact will take. */
	readonly position: number;
	/** The whole state, already serialized by its module. */
	readonly state: string;
	readonly gameDate: string;
	/**
	 * The season day the career is at after this command, as its overview
	 * shows it: it closes a ranking week before the next series (plan 51, P2).
	 */
	readonly reached?: number | undefined;
	/** The rules the state follows, when its module keeps them (P8). */
	readonly simVersion?: number | undefined;
	readonly last: LastCommand;
	/** The series records this command played, one row each. */
	readonly series?: readonly SeriesRow[];
	/**
	 * The year of the season this command closed: the rows already saved move
	 * under it, so the new season's, which repeat their ids, never replace
	 * them (#1429).
	 */
	readonly closedSeason?: number | undefined;
}

interface LoadedCareer {
	/** Last season's results, changed objectives, club changes and the boundary of a late activation. */
	readonly boardFacts: readonly Fact[];
	/** The `finance.*` facts of the season in play (plan 30, #1612). */
	readonly financeFacts: readonly Fact[];
	readonly meta: CareerMeta & {
		readonly schemaVersion: number;
		readonly gameDate: string;
	};
	/** The content copy, as its module wrote it. */
	readonly content: string;
	readonly position: number;
	readonly state: string;
	/** The series rows of the season in play. */
	readonly series: readonly SeriesRow[];
	/**
	 * The rows of closed seasons (`<year>:<id>`, #1429) the host has to check:
	 * all but those of `checkedSeasons`. Each is read from the file when it is
	 * asked for, so a long career is never whole in memory (#1837): go through
	 * them once, before the store writes or closes.
	 */
	readonly closedSeries: Iterable<SeriesRow>;
	/** The closed seasons whose rows are the same it checked before (#1966). */
	readonly checkedSeasons: ReadonlySet<number>;
	/** The year of the first season, so the host can tell a closed one is lost. */
	readonly firstSeason: number | undefined;
	readonly last: LastCommand;
}

export interface CareerStore extends NewsFile, MailFile {
	load(): LoadedCareer;
	/**
	 * Keeps the closed seasons of the last `load` as checked, once the host has
	 * accepted all their rows: the next load tells them if they are the same.
	 * It is best effort: what fails here only makes the next load check again.
	 */
	rememberChecked(): void;
	/** Movements across all seasons, in fact order. */
	moves(): Projections["moves"];
	/** Every fact of the staff and its season, for their posts (#1941). */
	staffFacts(): readonly { readonly year: number; readonly fact: Fact }[];
	/** The record of `series` in the closed season `year` (#1595). */
	closedSeries(year: number, series: string): string | undefined;
	/** The facts of `types` since the week the market opened (#1887). */
	factsSince(start: LogStart, types: readonly string[]): readonly Fact[];
	/** The first fact of `type` of a season, if it has any (#1434). */
	factOfYear(year: number, type: string): Fact | undefined;
	/** Writes one command in one transaction; it is on disk when this returns. */
	save(record: CommandRecord): void;
	/** The head-to-head of `year` between two teams, from its own row (#1166). */
	headToHead(
		year: number,
		a: string,
		b: string,
	): Projections["headToHead"][number] | undefined;
	/** Games and wins by player and champion for Roles. */
	playerStats(players: readonly string[]): ReturnType<typeof readPlayerStats>;
	/**
	 * The rows what `player`, or everyone, won in the career is told from (plan
	 * 27). For everyone, each starting year keeps the same object until another
	 * competition ends (#2020, #2158). Omit the year for the full history.
	 */
	recordRows(
		player?: string,
		fromYear?: number,
	): ReturnType<typeof readRecordRows>;
	/** Every split won in the career, oldest first (plan 27, #1722). */
	titles(): Projections["titles"];
	/** The rows the history of a year, a club or a player is told from (H4). */
	historyRows(of: HistoryOf): HistoryRows;
	/** The series that decided a stage, in a closed season with its `year`. */
	finalSeries(
		stage: { readonly competition: string; readonly stage: string },
		year?: number,
	): FinalRecord | undefined;
	/** The rows a trajectory is told from, without the player tables (#1166). */
	trajectoryRows(): Pick<Projections, "trajectory" | "honours">;
	/** The career as it was before a day, whatever is saved of it (#2085). */
	past(before: SeasonDay): PastRows;
	/** Who took and lost each AI club (#1762). */
	managers(): Projections["managers"];
	/** The rows the trajectory of an AI manager, now at `team`, is told from. */
	managerRows(
		manager: string,
		team: string | null,
	): Pick<Projections, "managers" | "placings" | "honours">;
	rankingStandings(): ReturnType<typeof readRankingStandings>;
	homeRanking(
		limit: number,
		managed: string | null,
		rival: string | null,
	): ReturnType<typeof readHomeRanking>;
	rankingWeeks(team: string): Projections["rankingWeeks"];
	rankingSeries(
		team: string,
		window: RankingWindow,
	): Projections["rankingSeries"];
	/** Players' sums of season `year` per competition and role (plan 42, E6). */
	statSums(year: number, filter: StatFilter): PlayerSums[];
	/** Teams' sums of season `year` in `competition` (plan 42, E6). */
	teamSums(year: number, competition: string): TeamSums[];
	close(): void;
}

/** The rows `load` reads, as this build writes them. */
const metaRow = z.object({
	schema_version: z.int(),
	game_version: z.string(),
	content_version: z.int(),
	sim_version: z.int(),
	game_date: z.string(),
});
const stateRow = z.object({
	position: z.int(),
	state: z.string(),
	last_expected: z.int(),
	last_key: z.string(),
});
/** The bytes the saved state and its last key take, before the next ones. */
const roomRow = positionRow.extend({ state: z.int(), key: z.int() });
const seriesRow = z.object({ id: z.string(), record: z.string() });

/** A career of a newer schema than this build reads: it is not opened (P7). */
export class CareerTooNew extends Error {
	constructor(
		readonly version: number,
		readonly supported: number,
	) {
		super(
			`The career has schema version ${version}; this build reads up to ${supported}`,
		);
	}
}

/**
 * A connection in WAL (plan 28, G3): a COMMIT reaches the log on disk before
 * the answer, so a killed process reopens at its last COMMIT.
 */
const connect = (path: string) => {
	const db = new DatabaseSync(path);
	try {
		db.exec("PRAGMA journal_mode = WAL");
		db.exec("PRAGMA synchronous = FULL");
	} catch (error) {
		db.close();
		throw error;
	}
	return db;
};

/** Moves the log into the file, so a closed career is one file, and closes it. */
const close = (db: DatabaseSync) => {
	try {
		db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
	} finally {
		db.close();
	}
};

/** The career's file and the WAL files SQLite keeps beside it. */
const removeCareer = (path: string) => {
	for (const suffix of ["", "-wal", "-shm"])
		rmSync(`${path}${suffix}`, { force: true });
};

/**
 * The series rows of the season in play. A closed season's rows carry its
 * year, `<year>:<id>` (#1429). A series id is a JSON array (#1359): it never
 * starts with a digit, so no row of the season in play looks like one.
 */
const IN_PLAY_SERIES = "id NOT GLOB '[0-9]*:*'";

/** Encodes every fact first, so a fact that cannot be stored writes nothing. */
const encode = (facts: readonly Fact[]) =>
	facts.map((fact) => [fact.position, fact.type, encodeFact(fact)] as const);

/**
 * The club the user took in these facts, if any (plan 14 §6, C1): the career
 * manager lists the career with it from then on.
 */
const arrivedAt = (facts: readonly Fact[]) => {
	const to = [...facts]
		.reverse()
		.find(({ type }) => type === "career.offerAccepted")?.to;
	return typeof to === "string" ? to : undefined;
};

/** What a state that no longer fits its row gets, over its own size. */
const ROOM_GROWTH = 1.5;
/** A state under a page is a page whatever it holds. */
const PAGE = 4096;

/**
 * The space before the state of a command with a short key. The row holds the
 * length of the key before the state, in one byte up to 57 and in two from
 * there on: the space makes up for the second.
 */
const leadOf = (keySize: number) => (keySize < 58 ? " " : "");

/**
 * The state with spaces around its JSON, which readers skip, so its row keeps
 * the size it has in the file, `saved`: SQLite writes a row of the same size
 * over the old one, and only the pages that differ (#2050). Of another size,
 * it writes the whole state again.
 */
const inItsRoom = (
	state: string,
	key: string,
	saved: { readonly state: number; readonly key: number },
) => {
	const keySize = Buffer.byteLength(key);
	const size = Buffer.byteLength(state) + keySize;
	if (size < PAGE) return state;
	const room = saved.state + saved.key - leadOf(saved.key).length;
	const next =
		size <= room ? room : Math.ceil((size * ROOM_GROWTH) / PAGE) * PAGE;
	return leadOf(keySize) + state + " ".repeat(next - size);
};

/** Encodes the record now and returns the writes for its transaction. */
const writes = (record: CommandRecord) => {
	const lines = encode(record.last.facts);
	return (db: DatabaseSync) => {
		const saved = roomRow.parse(
			db
				.prepare(
					"SELECT position, octet_length(state) AS state, octet_length(last_key) AS key FROM state",
				)
				.get(),
		);
		if (saved.position !== record.last.expectedPosition) {
			throw new Error(
				`The career is at position ${saved.position}, not ${record.last.expectedPosition}`,
			);
		}
		const insert = db.prepare(
			"INSERT INTO facts (position, type, fact) VALUES (?, ?, ?)",
		);
		for (const line of lines) insert.run(...line);
		project(
			db,
			record.last.expectedPosition,
			record.last.facts,
			record.position,
			record.reached,
		);
		db.prepare(
			"UPDATE state SET position = ?, state = ?, last_expected = ?, last_key = ?",
		).run(
			record.position,
			inItsRoom(record.state, record.last.key, saved),
			record.last.expectedPosition,
			record.last.key,
		);
		db.prepare(
			"UPDATE meta SET game_date = ?, sim_version = coalesce(?, sim_version)",
		).run(record.gameDate, record.simVersion ?? null);
		const club = arrivedAt(record.last.facts);
		if (club !== undefined) db.prepare("UPDATE meta SET team = ?").run(club);
		if (record.closedSeason !== undefined)
			db.prepare(`UPDATE series SET id = ? || id WHERE ${IN_PLAY_SERIES}`).run(
				`${record.closedSeason}:`,
			);
		// A series saved again keeps its row, and so its place in the load order.
		const series = db.prepare(
			"INSERT INTO series (id, record) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET record = excluded.record",
		);
		for (const { id, record: json } of record.series ?? [])
			series.run(id, json);
	};
};

/**
 * What the boards, their objectives and the wait of a sacked user are rebuilt from: the last
 * closed season, from its start, and the current.
 * The results count up to the last season start, move, takeover or activation.
 * Each boundary is read from the end, so no earlier season is (#1966).
 */
function boardFacts(db: DatabaseSync) {
	return db
		.prepare(`WITH boundary AS MATERIALIZED (SELECT
			(SELECT position FROM facts WHERE type IN ('season.created','career.offerAccepted','career.managerHired','career.sackingEnabled')
				ORDER BY position DESC LIMIT 1) AS cutoff,
			(SELECT position FROM facts WHERE type = 'season.created'
				ORDER BY position DESC LIMIT 1) AS season)
		SELECT fact FROM facts, boundary
		WHERE position >= (SELECT position FROM facts WHERE type = 'season.created' ORDER BY position DESC LIMIT 1 OFFSET 1)
		AND (type IN ('season.created','career.offerAccepted','career.managerLeft','career.sackingEnabled','career.waitingStarted','career.ended','career.objectiveChanged')
			OR (type = 'career.managerHired' AND position > season)
			OR (type IN ('competition.stageFinished','competition.qualified')
				AND position < cutoff))
		ORDER BY position`)
		.all()
		.map((row) => factOf(row.fact));
}

/** What the decisions of the first season changed: it has no closed one behind. */
const firstObjectiveChanges = (db: DatabaseSync) =>
	db
		.prepare(
			"SELECT fact FROM facts WHERE type = 'career.objectiveChanged' ORDER BY position",
		)
		.all()
		.map((row) => factOf(row.fact));

/**
 * What the money of the season in play is folded from. Both ends of the read
 * are found once: the start of the season, walking back from the last fact,
 * and the facts from there on by their key.
 */
const financeFacts = (db: DatabaseSync) =>
	db
		.prepare(`SELECT fact FROM facts
		WHERE position > (SELECT position FROM facts WHERE type = 'season.created' ORDER BY position DESC LIMIT 1)
		AND type IN ('finance.budgetSet','finance.moved','finance.requestResolved','finance.adjusted')
		ORDER BY position`)
		.all()
		.map((row) => factOf(row.fact));

/** Found through the moves, which know their season and are few. */
const staffFacts = (db: DatabaseSync) =>
	db
		.prepare(`SELECT DISTINCT moves.position, moves.year, facts.fact
		FROM projections_moves AS moves JOIN facts ON facts.position = moves.position
		WHERE moves.kind = 'staff' ORDER BY moves.position`)
		.all()
		.map((row) => ({ year: z.int().parse(row.year), fact: factOf(row.fact) }));

/**
 * The year of the first season the career created. It is among its first
 * facts, so this reads no further into a long career.
 */
const firstSeason = (db: DatabaseSync) => {
	const row = db
		.prepare(
			"SELECT fact FROM facts WHERE type = 'season.created' ORDER BY position LIMIT 1",
		)
		.get();
	return row && z.int().parse(factOf(row.fact).year);
};

/** The series rows of the season in play, in the order they were saved. */
const seriesInPlay = (db: DatabaseSync) =>
	db
		.prepare(
			`SELECT id, record FROM series WHERE ${IN_PLAY_SERIES} ORDER BY rowid`,
		)
		.all()
		.map((row) => seriesRow.parse(row));

/** The rows of every closed season but those of `checked`, one at a time. */
function* closedSeries(db: DatabaseSync, checked: ReadonlySet<number>) {
	const rows = db.prepare(
		`SELECT id, record FROM series WHERE id GLOB '[0-9]*:*'
		AND substr(id, 1, 5) NOT IN (SELECT value FROM json_each(?)) ORDER BY rowid`,
	);
	const years = JSON.stringify(Array.from(checked, (year) => `${year}:`));
	for (const row of rows.iterate(years))
		yield readSaved(() => seriesRow.parse(row));
}

/** One series of a closed season, by its key. */
const closedRecord = (db: DatabaseSync, year: number, series: string) => {
	const row = db
		.prepare("SELECT id, record FROM series WHERE id = ?")
		.get(`${year}:${series}`);
	return row && seriesRow.parse(row).record;
};

const load = (
	db: DatabaseSync,
): LoadedCareer & { readonly closed: ReadonlyMap<number, string> } => {
	const meta = metaRow.parse(db.prepare("SELECT * FROM meta").get());
	const content = z
		.string()
		.parse(db.prepare("SELECT json FROM content").get()?.json);
	const state = stateRow.parse(db.prepare("SELECT * FROM state").get());
	// Nonnegative integer primary keys cover [0, N) iff there are N and the
	// last is N-1. Keep the queries separate for SQLite's count and max paths.
	const count = db.prepare("SELECT count(*) AS total FROM facts").get()?.total;
	const last = db
		.prepare("SELECT max(position) AS last FROM facts")
		.get()?.last;
	if (
		count !== state.position ||
		last !== (state.position === 0 ? null : state.position - 1) ||
		state.last_expected < 0 ||
		state.last_expected > state.position
	)
		throw new CareerUnreadable("Inconsistent fact positions");
	const facts = db
		.prepare(
			"SELECT position, fact FROM facts WHERE position >= ? ORDER BY position",
		)
		.all(state.last_expected)
		.map(factAt);
	const closed = closedSeasonDigests(db);
	const checkedSeasons = readChecked(db, closed);
	return {
		meta: {
			schemaVersion: meta.schema_version,
			gameVersion: meta.game_version,
			contentVersion: meta.content_version,
			simVersion: meta.sim_version,
			gameDate: meta.game_date,
		},
		content,
		position: state.position,
		boardFacts: closed.size ? boardFacts(db) : firstObjectiveChanges(db),
		financeFacts: financeFacts(db),
		// Without the spaces that keep the size of its row.
		state: state.state.trim(),
		series: seriesInPlay(db),
		closedSeries: closedSeries(db, checkedSeasons),
		checkedSeasons,
		closed,
		firstSeason: firstSeason(db),
		last: {
			expectedPosition: state.last_expected,
			key: state.last_key,
			facts,
		},
	};
};

/**
 * Brings the career to the schema of `migrations`, all in one transaction: a
 * migration that fails leaves the file as it was. A career already there is
 * not written.
 */
const migrate = (db: DatabaseSync, migrations: readonly Migration[]) => {
	const version = z
		.int()
		.parse(db.prepare("SELECT schema_version FROM meta").get()?.schema_version);
	const supported = schemaVersionOf(migrations);
	if (version > supported) throw new CareerTooNew(version, supported);
	if (version === supported) return;
	transaction(db, () => {
		for (const [index, { sql, state, content }] of migrations.entries()) {
			const to = index + 2;
			if (to <= version) continue;
			if (sql) db.exec(sql);
			if (state) {
				const saved = z
					.string()
					.parse(db.prepare("SELECT state FROM state").get()?.state);
				db.prepare("UPDATE state SET state = ?").run(state(saved));
			}
			if (content) {
				const saved = z
					.string()
					.parse(db.prepare("SELECT json FROM content").get()?.json);
				db.prepare("UPDATE content SET json = ?").run(content(saved));
			}
			db.prepare("UPDATE meta SET schema_version = ?").run(to);
		}
	});
};

/** An honour comes with the last stage of its competition. */
const endsStage = ({ type }: Fact) => type === "competition.stageFinished";

export const storeOf = (db: DatabaseSync): CareerStore => {
	/** The closed seasons of the last load, if any is still to remember. */
	let toRemember: ReadonlyMap<number, string> = new Map();
	const records = new Map<
		number | undefined,
		ReturnType<typeof readRecordRows>
	>();
	return {
		load: () => {
			const { closed, ...loaded } = readSaved(() => load(db));
			const known = closed.size === loaded.checkedSeasons.size;
			toRemember = known ? new Map() : closed;
			return loaded;
		},
		rememberChecked: () => {
			if (!toRemember.size) return;
			try {
				transaction(db, () => writeChecked(db, toRemember));
			} catch (error) {
				console.error("Could not remember the checked seasons", error);
			}
			toRemember = new Map();
		},
		moves: () => readSaved(() => readMoves(db)),
		staffFacts: () => readSaved(() => staffFacts(db)),
		closedSeries: (year, series) =>
			readSaved(() => closedRecord(db, year, series)),
		factsSince: (start, types) =>
			readSaved(() => readFactsSince(db, start, types)),
		factOfYear: (year, type) => readSaved(() => readFactOfYear(db, year, type)),
		save: (record) => {
			const apply = writes(record);
			transaction(db, () => apply(db));
			if (record.last.facts.some(endsStage)) records.clear();
		},
		headToHead: (year, a, b) => readHeadToHead(db, year, a, b),
		playerStats: (players) => readPlayerStats(db, players),
		recordRows: (player, fromYear) => {
			if (player !== undefined) return readRecordRows(db, { player, fromYear });
			const cached = records.get(fromYear);
			if (cached) return cached;
			const all = records.get(undefined);
			const rows =
				all && fromYear !== undefined
					? recordRowsSince(all, fromYear)
					: readRecordRows(db, { fromYear });
			records.set(fromYear, rows);
			return rows;
		},
		titles: () => readTitles(db),
		historyRows: (of) => readHistoryRows(db, of),
		finalSeries: (stage, year) => readFinalSeries(db, stage, year),
		awardRows: (year) => readRecordRows(db, { year }),
		newsGames: (position, count) => readNewsGames(db, position, count),
		newsTransfers: (year, week, position) => {
			const start = readWeekStart(db, year, week);
			return start === undefined ? [] : readNewsTransfers(db, start, position);
		},
		newsLastSeries: (team, position, rival) =>
			readLastSeries(db, team, position, rival),
		newsSeries: (year) => readYearSeries(db, year),
		newsWeeks: () => readWeeks(db),
		newsRows: (week, end, types) => readNewsRows(db, week, end, types),
		mailRows: (before, count) => readMailRows(db, before, count),
		mailThreads: () => readMailThreads(db),
		factsAt: (positions) => readFactsAt(db, positions),
		weekStart: (year, week) => readWeekStart(db, year, week),
		trajectoryRows: () => readTrajectoryRows(db),
		past: (before) => readPast(db, before),
		managers: () => readManagers(db),
		managerRows: (manager, team) => readManagerRows(db, manager, team),
		rankingStandings: () => readRankingStandings(db),
		homeRanking: (limit, managed, rival) =>
			readHomeRanking(db, limit, managed, rival),
		rankingWeeks: (team) => readRankingWeeks(db, team),
		rankingSeries: (team, window) => readRankingSeries(db, team, window),
		statSums: (year, filter) => readStatSums(db, year, filter),
		teamSums: (year, competition) => readTeamSums(db, year, competition),
		close: () => close(db),
	};
};

/**
 * Creates the file of a new career with its first command (`career.create`)
 * and, when given, its label (#967), all in one transaction: a process killed
 * meanwhile leaves the career whole or absent. It never touches a file that
 * already exists. Its tables are v1 plus the SQL of each migration, so a new
 * career and a migrated one have the same schema.
 */
export const createCareer = (
	path: string,
	career: {
		readonly meta: CareerMeta;
		/** The career's content copy, already serialized by its module. */
		readonly content: string;
		readonly record: CommandRecord;
		/** What the career manager lists; it needs the columns of v2. */
		readonly label?: CareerLabel;
	},
	migrations: readonly Migration[] = MIGRATIONS,
): CareerStore => {
	if (existsSync(path)) throw new Error(`A career already exists at ${path}`);
	const first = writes(career.record);
	let db: DatabaseSync;
	try {
		db = connect(path);
	} catch (error) {
		removeCareer(path);
		throw error;
	}
	try {
		transaction(db, () => {
			db.exec(SCHEMA_V1);
			for (const { sql } of migrations) if (sql) db.exec(sql);
			const { meta, record } = career;
			db.prepare(
				"INSERT INTO meta (id, schema_version, game_version, content_version, sim_version, game_date) VALUES (1, ?, ?, ?, ?, ?)",
			).run(
				schemaVersionOf(migrations),
				meta.gameVersion,
				meta.contentVersion,
				meta.simVersion,
				record.gameDate,
			);
			db.prepare("INSERT INTO content (id, json) VALUES (1, ?)").run(
				career.content,
			);
			db.prepare(
				"INSERT INTO state (id, position, state, last_expected, last_key) VALUES (1, 0, '', 0, '')",
			).run();
			createProjections(db);
			if (career.label) {
				const { name, ironman, team, contentLabel, lastOpened } = career.label;
				db.prepare(
					"UPDATE meta SET name = ?, ironman = ?, team = ?, content_label = ?, last_opened = ?",
				).run(name, ironman ? 1 : 0, team, contentLabel, lastOpened);
			}
			first(db);
		});
	} catch (error) {
		db.close();
		removeCareer(path);
		throw error;
	}
	return storeOf(db);
};

/**
 * Opens the file of a saved career, migrated to the schema of `migrations`
 * (P7); it never creates one. A career of a newer schema throws `CareerTooNew`
 * and nothing is written. `accept` reads the career before what opening it
 * wrote is committed: a career it refuses stays as it was (#2070).
 */
export const openCareer = (
	path: string,
	migrations: readonly Migration[] = MIGRATIONS,
	accept?: (store: CareerStore) => void,
): CareerStore => {
	if (!existsSync(path)) throw new Error(`Career not found: ${path}`);
	const db = connect(path);
	try {
		const meta = db
			.prepare(
				"SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'meta'",
			)
			.get();
		if (!meta) throw new Error(`${path} is not a career`);
		const store = storeOf(db);
		// It takes the write lock only if there is something to write.
		const open = () => {
			readSaved(() => migrate(db, migrations));
			syncProjections(db);
			accept?.(store);
		};
		transaction(db, open, "BEGIN");
		return store;
	} catch (error) {
		db.close();
		throw error;
	}
};
