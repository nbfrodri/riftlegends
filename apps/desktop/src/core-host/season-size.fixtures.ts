import { createHash } from "node:crypto";
import { copyFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import {
	CONTRACT_VERSION,
	careerCommands,
	competitionCommands,
	encodeFact,
	parseCommand,
} from "@rift-legends/contracts";
import {
	type CareerState,
	CONTENT_VERSION,
	careerContent,
	careerDispatcher,
	careerStateWith,
	type Fact,
	loadRealCareerContent,
	loadRealExhibitionContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	type SavedSeason,
	type Session,
	saveSeason,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";
import {
	type CareerStore,
	type CommandRecord,
	createCareer,
	recordOf,
	SCHEMA_VERSION,
} from "@rift-legends/persistence";
import { playToTheEnd } from "../../../../packages/core/career/career.fixtures";
import {
	diskProbe,
	percentile,
} from "../../../../packages/persistence/test/disk-probe";
import { INITIAL_BATCH, nextBatch } from "../shared/advance-batch";
import { careerSnapshot } from "./career";

type SeasonState = Parameters<typeof seasonDispatcher.handle>[0]["state"];

/**
 * What a season leaves in a career file (plan 13, D5). Since #726 the season
 * emits only the compact facts of the AI series (decision P3).
 */
export interface SizeReport {
	readonly days: number;
	readonly commands: number;
	/** Each series: its games and the bytes of its facts. */
	readonly series: { games: number; bytes: number }[];
	readonly facts: Written;
	readonly byType: Record<string, number>;
	/** Milliseconds of each command: serializing the state and the write. */
	readonly saves: { serialize: number; write: number }[];
	/** The disk alone while it was played (`diskProbe`), in milliseconds. */
	readonly disk: readonly number[];
	/**
	 * At the end: the state row, its series rows and the content copy that
	 * neither holds.
	 */
	readonly state: { bytes: number; series: number; content: number };
}

interface Written {
	bytes: number;
	rows: number;
	/** Each command's facts compressed on their own, summed. */
	gzip: number;
	/** Size of the SQLite file at the end. */
	file: number;
}

/**
 * The career file's tables as plan 13 draws them: facts in canonical JSON and
 * the state in its own, with one row per series record (#727).
 */
function openCareerFile(path: string) {
	/** Chained seasons share one file: positions and series ids continue. */
	let base = 0;
	let prefix = "";
	const db = new DatabaseSync(path);
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA synchronous = FULL;
		CREATE TABLE facts (position INTEGER PRIMARY KEY, type TEXT NOT NULL, fact TEXT NOT NULL);
		CREATE TABLE state (id INTEGER PRIMARY KEY CHECK (id = 1), position INTEGER NOT NULL, state TEXT NOT NULL);
		CREATE TABLE series (id TEXT PRIMARY KEY, record TEXT NOT NULL);
	`);
	const insert = db.prepare("INSERT INTO facts VALUES (?, ?, ?)");
	const save = db.prepare("INSERT OR REPLACE INTO state VALUES (1, ?, ?)");
	const series = db.prepare("INSERT OR REPLACE INTO series VALUES (?, ?)");
	return {
		/** One command: its facts, the state and its new series rows in one transaction. */
		write(
			facts: readonly { fact: Fact; line: string }[],
			position: number,
			saved: SavedSeason,
		) {
			const started = performance.now();
			db.exec("BEGIN IMMEDIATE");
			for (const { fact, line } of facts)
				insert.run(base + fact.position, fact.type, line);
			save.run(base + position, saved.state);
			for (const { id, record } of saved.series)
				series.run(prefix + id, record);
			db.exec("COMMIT");
			return performance.now() - started;
		},
		/** The next season of the same career. */
		startSeason(nextBase: number, nextPrefix: string) {
			base = nextBase;
			prefix = nextPrefix;
		},
		/** Bytes of each table and index (`dbstat`), after a checkpoint. */
		tables() {
			db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
			const rows = db
				.prepare("SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name")
				.all();
			const tables: Record<string, number> = {};
			for (const { name, bytes } of rows) {
				if (typeof name !== "string" || typeof bytes !== "number") continue;
				// An index counts for its table: `sqlite_autoindex_series_1`.
				const table = name
					.replace(/^sqlite_autoindex_/, "")
					.replace(/_\d+$/, "");
				tables[table] = (tables[table] ?? 0) + bytes;
			}
			return { tables, file: statSync(path).size };
		},
		close() {
			db.close();
			return statSync(path).size;
		},
	};
}

type CareerFile = ReturnType<typeof openCareerFile>;

/**
 * Plays a whole season AI against AI through the season dispatcher, as the
 * host does, and writes every command to a career file.
 */
export function measureSeason(
	body: object,
	dir: string,
	/** An open file to add this season to (see `measureGrowth`). */
	into?: CareerFile,
): SizeReport {
	const file = into ?? openCareerFile(join(dir, "career.sqlite"));
	const facts: Written = { bytes: 0, rows: 0, gzip: 0, file: 0 };
	const byType: Record<string, number> = {};
	const series: SizeReport["series"] = [];
	const saves: SizeReport["saves"] = [];
	const probe = diskProbe(dir);
	let open: SizeReport["series"][number] | undefined;
	let seriesBytes = 0;

	let session: Session<SeasonState> = openSession(
		1,
		seasonStateWith(function* () {
			yield {
				content: packagedDraftContent,
				match: packagedMatchContent,
				version: CONTENT_VERSION,
			};
			yield loadRealExhibitionContent();
		}),
	);
	const envelope = { v: CONTRACT_VERSION, sessionId: session.id } as const;

	const send = (kind: string, payload: object) => {
		const parsed = parseCommand(competitionCommands, {
			...envelope,
			kind,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const { session: next, response } = seasonDispatcher.handle(
			session,
			parsed.command,
		);
		if (!response.ok) throw new Error(JSON.stringify(response.error));
		const previous = session.state;
		session = next;

		const lines = response.facts.map((fact) => ({
			fact,
			line: encodeFact(fact),
		}));
		for (const { fact, line } of lines) {
			const bytes = Buffer.byteLength(line);
			byType[fact.type] = (byType[fact.type] ?? 0) + bytes;
			facts.bytes += bytes;
			if (fact.type === "series.started") open = { games: 0, bytes: 0 };
			if (!open) continue;
			open.bytes += bytes;
			if (fact.type === "match.ended") open.games++;
			if (fact.type === "competition.seriesRecorded") {
				series.push(open);
				open = undefined;
			}
		}
		facts.rows += lines.length;
		if (lines.length)
			facts.gzip += gzipSync(lines.map(({ line }) => line).join("\n")).length;

		const started = performance.now();
		const saved = saveSeason(session.state, previous);
		for (const { record } of saved.series)
			seriesBytes += Buffer.byteLength(record);
		saves.push({
			serialize: performance.now() - started,
			write: file.write(lines, session.position, saved),
		});
		probe.command();
	};

	const today = () => {
		const result = seasonDispatcher.query(session, {
			...envelope,
			kind: "season.overview",
			params: {},
		});
		if (!result.ok) throw new Error("overview");
		return (result.view as { day: number | null }).day;
	};

	send("season.create", body);
	let days = 0;
	for (let day = today(); day !== null; day = today()) {
		send("season.playDay", { day });
		days++;
	}
	probe.close();
	facts.file = into ? file.tables().file : file.close();
	return {
		days,
		commands: saves.length,
		series,
		facts,
		byType,
		saves,
		disk: probe.times,
		state: {
			bytes: Buffer.byteLength(saveSeason(session.state).state),
			series: seriesBytes,
			content: Buffer.byteLength(JSON.stringify(session.state.season?.content)),
		},
	};
}

/** One closed season of a chained career (plan 13, #982). */
export interface GrowthPoint {
	readonly season: number;
	/** Career file after this season, checkpointed. */
	readonly file: number;
	/** Fact rows in the file so far. */
	readonly rows: number;
	/** Bytes of each table and its indexes (`dbstat`). */
	readonly tables: Record<string, number>;
	/** One copy of the file, as `backups/<id>/` keeps it. */
	readonly copy: number;
	/** p95 of saving a command of this season, serialize plus write. */
	readonly saveP95: number;
	/** Opening the file and reading its state, series and fact count. */
	readonly openMs: number;
}

/**
 * Plays `seasons` real seasons AI against AI one after another into the same
 * career file (the core cannot chain seasons before Phase 6, so each one is a
 * new season with its own seed whose facts and series follow the previous
 * ones). The state row holds only the open season, as it would without
 * compaction of closed ones. Returns the file after each season.
 */
export function measureGrowth(
	body: (season: number) => object,
	seasons: number,
	dir: string,
): { seasons: GrowthPoint[] } {
	const path = join(dir, "career.sqlite");
	const file = openCareerFile(path);
	const points: GrowthPoint[] = [];
	let rows = 0;
	for (let n = 1; n <= seasons; n++) {
		file.startSeason(rows, `s${n}:`);
		const report = measureSeason(body(n), dir, file);
		rows += report.facts.rows;
		const { tables, file: size } = file.tables();
		const copyPath = join(dir, `copy-${n}.sqlite`);
		copyFileSync(path, copyPath);
		const started = performance.now();
		const reopened = new DatabaseSync(path);
		reopened.prepare("SELECT state FROM state").all();
		reopened.prepare("SELECT id, record FROM series").all();
		reopened.prepare("SELECT COUNT(*) FROM facts").all();
		reopened.close();
		points.push({
			season: n,
			file: size,
			rows,
			tables,
			copy: statSync(copyPath).size,
			saveP95: percentile(
				report.saves.map((save) => save.serialize + save.write),
				0.95,
			),
			openMs: performance.now() - started,
		});
	}
	file.close();
	return { seasons: points };
}

/** Why a career saved: the kind of command, as the app sends them. */
export type SaveKind = "draft" | "mid-day" | "day" | "series";

/** What one command of `measureCareer` cost to save. */
export interface CareerSave {
	readonly kind: SaveKind;
	readonly serialize: number;
	readonly write: number;
	/** The pages of the state that changed, the facts and the series rows. */
	readonly bytes: number;
	/** The games already finished in the user's Bo5 in play (#1824). */
	readonly bo5Games?: number | undefined;
}

/** A page of SQLite: what a save writes of the state, at least. */
const PAGE = 4096;

/** The bytes of the pages of `state` that differ from the last one saved. */
function changedPages(state: Buffer, before: Buffer) {
	let bytes = 0;
	for (let at = 0; at < state.length; at += PAGE)
		if (!state.subarray(at, at + PAGE).equals(before.subarray(at, at + PAGE)))
			bytes += PAGE;
	return bytes;
}

/**
 * What changes with a command (#2050): its facts, its series rows and the
 * pages of the state's JSON that differ from the last one's. It compares the
 * records, not the file: `save-pages.test.ts` counts what is written.
 */
const bytesOf = ({ state, series = [], last }: CommandRecord, before: Buffer) =>
	[
		...series.map(({ record }) => record),
		...last.facts.map((fact) => encodeFact(fact)),
	].reduce(
		(sum, json) => sum + Buffer.byteLength(json),
		changedPages(Buffer.from(state), before),
	);

/** The games finished in the user's Bo5, unless it is over: then it is closed. */
function bo5Games({ career }: CareerState) {
	const series = career?.season.human?.state;
	return series?.config?.format === "bo5" && series.phase !== "over"
		? series.matches.length
		: undefined;
}

function openBenchCareer(): Session<CareerState> {
	return openSession(
		1,
		careerStateWith({
			id: "bench",
			gameVersion: "bench",
			schemaVersion: SCHEMA_VERSION,
			content: {
				fictional: () => {
					throw new Error("The bench plays the real content");
				},
				real: loadRealCareerContent,
			},
		}),
	);
}

function saveKind(command: string, state: CareerState): SaveKind {
	if (command === "season.playDay")
		return state.career?.season?.dayLog ? "mid-day" : "day";
	return command.startsWith("season.play") ||
		command === "season.simulateSeries"
		? "series"
		: "draft";
}

/**
 * Plays a real career to the end of its season as the app does (#729): days
 * in adaptive batches, the user's series drafted command by command or
 * simulated in turns, each command saved in the career's file by the host's
 * own snapshot. Returns what each save cost, by the kind of command, and what
 * the disk alone did meanwhile (`diskProbe`).
 */
export function measureCareer(team: string, seed: number, dir: string) {
	let maxSeries = INITIAL_BATCH;
	let overviews = 0;
	let session = openBenchCareer();
	let store: CareerStore | undefined;
	let lastState = Buffer.alloc(0);
	const saves: CareerSave[] = [];
	const probe = diskProbe(dir);

	const send = (kind: string, payload: object) => {
		const startBatch = performance.now();
		const parsed = parseCommand(careerCommands, {
			v: CONTRACT_VERSION,
			sessionId: session.id,
			kind,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const handled = careerDispatcher.handle(session, parsed.command);
		if (!handled.response.ok)
			throw new Error(`${kind}: ${JSON.stringify(handled.response.error)}`);
		const previous = session.state;
		session = handled.session;

		const started = performance.now();
		const record = recordOf(session, careerSnapshot, previous);
		const serialized = performance.now();
		if (store) store.save(record);
		else
			store = createCareer(join(dir, "career.sqlite"), {
				meta: { gameVersion: "bench", contentVersion: 0, simVersion: 1 },
				content: careerContent(session.state),
				record,
			});
		const written = performance.now();
		if (kind !== "career.create") {
			saves.push({
				kind: saveKind(kind, session.state),
				serialize: serialized - started,
				write: written - serialized,
				bytes: bytesOf(record, lastState),
				bo5Games: bo5Games(session.state),
			});
		}
		probe.command();
		lastState = Buffer.from(record.state);
		if (kind === "season.playDay")
			maxSeries = nextBatch(handled.response.facts, written - startBatch);
		return handled.response.facts as never;
	};
	const query = (kind: string, params: object) => {
		if (kind === "season.overview") overviews++;
		const result = careerDispatcher.query(session, {
			v: CONTRACT_VERSION,
			sessionId: session.id,
			kind,
			params,
		} as Parameters<typeof careerDispatcher.query>[1]);
		if (!result.ok) throw new Error(`${kind}: ${JSON.stringify(result.error)}`);
		return result.view as Record<string, unknown>;
	};

	send("career.create", { team, seed });
	const facts = playToTheEnd(
		{ send, query, season: () => session.state.career?.season },
		team,
		() => maxSeries,
	);
	store?.close();
	probe.close();
	const advances = saves.filter(
		({ kind }) => kind === "day" || kind === "mid-day",
	).length;
	const digest = createHash("sha256")
		.update(JSON.stringify(facts))
		.digest("hex");
	console.log(
		`career: ${advances} day saves, ${saves.length} total saves, ${overviews} season.overview queries, facts SHA-256 ${digest}`,
	);
	return { saves, disk: probe.times };
}
