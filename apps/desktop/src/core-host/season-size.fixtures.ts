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
	type Session,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";

type SeasonState = Parameters<typeof seasonDispatcher.handle>[0]["state"];

/** What a season leaves in a career file (plan 13, D5). */
export interface SizeReport {
	readonly days: number;
	readonly commands: number;
	/** Bytes of each series: its `match.event` facts and the rest. */
	readonly series: { games: number; timeline: number; compact: number }[];
	/** With every fact, and without `match.event` (decision P3). */
	readonly facts: Record<"all" | "compact", Written>;
	readonly byType: Record<string, number>;
	/** Milliseconds of each command: serializing the state and each write. */
	readonly saves: { serialize: number; all: number; compact: number }[];
	/** The serialized state at the end, and the content copy it leaves out. */
	readonly state: { bytes: number; content: number };
}

interface Written {
	bytes: number;
	rows: number;
	/** Each command's facts compressed on their own, summed. */
	gzip: number;
	/** Size of the SQLite file at the end. */
	file: number;
}

/** The career file's tables as plan 13 draws them; facts are canonical JSON. */
function openCareerFile(path: string) {
	const db = new DatabaseSync(path);
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA synchronous = FULL;
		CREATE TABLE facts (position INTEGER PRIMARY KEY, type TEXT NOT NULL, fact TEXT NOT NULL);
		CREATE TABLE state (id INTEGER PRIMARY KEY CHECK (id = 1), position INTEGER NOT NULL, state TEXT NOT NULL);
	`);
	const insert = db.prepare("INSERT INTO facts VALUES (?, ?, ?)");
	const save = db.prepare("INSERT OR REPLACE INTO state VALUES (1, ?, ?)");
	return {
		/** One command: its facts and the whole state in one transaction. */
		write(
			facts: readonly { fact: Fact; line: string }[],
			position: number,
			state: string,
		) {
			const started = performance.now();
			db.exec("BEGIN IMMEDIATE");
			for (const { fact, line } of facts)
				insert.run(fact.position, fact.type, line);
			save.run(position, state);
			db.exec("COMMIT");
			return performance.now() - started;
		},
		close() {
			db.close();
			return statSync(path).size;
		},
	};
}

/** `Map` and `Set` as tagged arrays; plan 13 (P5) settles the real format. */
const serialize = (value: unknown) =>
	JSON.stringify(value, (_key, item: unknown) =>
		item instanceof Map
			? { $map: [...item] }
			: item instanceof Set
				? { $set: [...item] }
				: item,
	);

/** The state a career would save: the season without its content copy. */
const stateOf = ({ season, human, dayLog }: SeasonState) =>
	serialize({
		season: season && { ...season, content: undefined },
		human,
		dayLog,
	});

/**
 * Plays a whole season AI against AI through the season dispatcher, as the
 * host does, and writes every command to two career files: one with every
 * fact and one without the timeline.
 */
export function measureSeason(body: object, dir: string): SizeReport {
	const files = {
		all: openCareerFile(join(dir, "all.sqlite")),
		compact: openCareerFile(join(dir, "compact.sqlite")),
	};
	const facts = {
		all: { bytes: 0, rows: 0, gzip: 0, file: 0 },
		compact: { bytes: 0, rows: 0, gzip: 0, file: 0 },
	};
	const byType: Record<string, number> = {};
	const series: SizeReport["series"] = [];
	const saves: SizeReport["saves"] = [];
	let open: SizeReport["series"][number] | undefined;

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

	const count = (written: Written, lines: readonly { line: string }[]) => {
		written.rows += lines.length;
		for (const { line } of lines) written.bytes += Buffer.byteLength(line);
		if (lines.length)
			written.gzip += gzipSync(lines.map(({ line }) => line).join("\n")).length;
	};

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
		session = next;

		const lines = response.facts.map((fact) => ({
			fact,
			line: encodeFact(fact),
		}));
		const compact = lines.filter(({ fact }) => fact.type !== "match.event");
		for (const { fact, line } of lines) {
			const bytes = Buffer.byteLength(line);
			byType[fact.type] = (byType[fact.type] ?? 0) + bytes;
			if (fact.type === "series.started")
				open = { games: 0, timeline: 0, compact: 0 };
			if (!open) continue;
			if (fact.type === "match.event") open.timeline += bytes;
			else open.compact += bytes;
			if (fact.type === "match.ended") open.games++;
			if (fact.type === "competition.seriesRecorded") {
				series.push(open);
				open = undefined;
			}
		}
		count(facts.all, lines);
		count(facts.compact, compact);

		const started = performance.now();
		const state = stateOf(session.state);
		saves.push({
			serialize: performance.now() - started,
			all: files.all.write(lines, session.position, state),
			compact: files.compact.write(compact, session.position, state),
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
	facts.all.file = files.all.close();
	facts.compact.file = files.compact.close();
	return {
		days,
		commands: saves.length,
		series,
		facts,
		byType,
		saves,
		state: {
			bytes: Buffer.byteLength(stateOf(session.state)),
			content: Buffer.byteLength(serialize(session.state.season?.content)),
		},
	};
}
