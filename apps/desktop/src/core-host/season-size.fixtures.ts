import { statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import {
	CONTRACT_VERSION,
	competitionCommands,
	encodeFact,
	parseCommand,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	type Fact,
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	type SavedSeason,
	type Session,
	saveSeason,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";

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
				insert.run(fact.position, fact.type, line);
			save.run(position, saved.state);
			for (const { id, record } of saved.series) series.run(id, record);
			db.exec("COMMIT");
			return performance.now() - started;
		},
		close() {
			db.close();
			return statSync(path).size;
		},
	};
}

/**
 * Plays a whole season AI against AI through the season dispatcher, as the
 * host does, and writes every command to a career file.
 */
export function measureSeason(body: object, dir: string): SizeReport {
	const file = openCareerFile(join(dir, "career.sqlite"));
	const facts: Written = { bytes: 0, rows: 0, gzip: 0, file: 0 };
	const byType: Record<string, number> = {};
	const series: SizeReport["series"] = [];
	const saves: SizeReport["saves"] = [];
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
			const { draft: content, match, version } = loadRealContent();
			yield { content, match, version };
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
	facts.file = file.close();
	return {
		days,
		commands: saves.length,
		series,
		facts,
		byType,
		saves,
		state: {
			bytes: Buffer.byteLength(saveSeason(session.state).state),
			series: seriesBytes,
			content: Buffer.byteLength(JSON.stringify(session.state.season?.content)),
		},
	};
}
