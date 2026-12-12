import { join } from "node:path";
import {
	CONTRACT_VERSION,
	competitionCommands,
	parseCommand,
} from "@rift-legends/contracts";
import {
	CONTENT_VERSION,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
	readSeason,
	type SeasonSession,
	type Session,
	saveSeason,
	seasonDispatcher,
	seasonStateWith,
} from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { draftTurn } from "../../core/career/career.fixtures";
import { season } from "../../core/competition/season-human.fixtures";
import {
	type CareerStore,
	createCareer,
	openCareer,
	persistCommand,
	recordOf,
	type Snapshot,
} from "../index";
import { meta, snapshotTo, tempDir } from "./toy";

// Plan 13, P5 (#727) with a real SQLite file: a season saved command by
// command reads back the same state from the file, with one row per series.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");

const content = {
	content: packagedDraftContent,
	match: packagedMatchContent,
	version: CONTENT_VERSION,
};

const saved: Snapshot<SeasonSession> = (state, previous) => ({
	...saveSeason(state, previous),
	gameDate: String(state.season?.year ?? 0),
});

const command = (
	session: Session<SeasonSession>,
	kind: string,
	payload: object,
) => {
	const parsed = parseCommand(competitionCommands, {
		v: CONTRACT_VERSION,
		sessionId: session.id,
		kind,
		expectedPosition: session.position,
		payload,
	});
	if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
	return parsed.command;
};

function playSaved(body: object) {
	const fresh = openSession<SeasonSession>(
		1,
		seasonStateWith(function* () {
			yield content;
		}),
	);
	const created = seasonDispatcher.handle(
		fresh,
		command(fresh, "season.create", body),
	);
	let session = created.session;
	const store: CareerStore = createCareer(file(), {
		meta,
		content: "{}",
		record: recordOf(session, saved, fresh.state),
	});
	const send = (kind: string, payload: object) => {
		const handled = persistCommand(
			store,
			seasonDispatcher.handle,
			session,
			command(session, kind, payload),
			saved,
		);
		if (!handled.response.ok)
			throw new Error(JSON.stringify(handled.response.error));
		session = handled.session;
	};
	const query = (kind: string, params: object) => {
		const result = seasonDispatcher.query(session, {
			v: CONTRACT_VERSION,
			sessionId: session.id,
			kind,
			params,
		} as Parameters<typeof seasonDispatcher.query>[1]);
		if (!result.ok) throw new Error(JSON.stringify(result.error));
		return result.view as Record<string, unknown>;
	};
	return { store, send, query, state: () => session.state };
}

describe("a season saved in a career file", () => {
	const { humanTeam: _, ...aiOnly } = season;

	// With the user, each day waits for its series, which is simulated; without
	// it, a day of two series stops after the first and keeps its day log.
	it.each([
		["with the user's series simulated", season, false],
		["in batches of one series", aiOnly, true],
	])("P5: reads back the state of every command, %s", (_name, body, logs) => {
		const game = playSaved(body);
		let dayLogs = 0;
		const check = () => {
			const store = openCareer(file());
			const loaded = store.load();
			store.close();
			const read = readSeason(loaded, content);
			expect(saveSeason(read).state).toBe(saveSeason(game.state()).state);
			expect(read.season?.records).toStrictEqual(game.state().season?.records);
			expect(read.dayLog).toStrictEqual(game.state().dayLog);
			if (read.dayLog) dayLogs++;
			return loaded.series.length;
		};
		let rows = 0;
		for (let guard = 0; guard < 100; guard++) {
			const running = game.state().season;
			if (running?.pending)
				game.send("season.simulateSeries", { series: running.pending });
			else if (running && running.outcomes.size < running.graph.nodes.size)
				game.send("season.playDay", {
					day: nextDay(game.state()),
					maxSeries: 1,
				});
			else break;
			rows = check();
		}
		game.store.close();
		expect(rows).toBe(game.state().season?.records.size);
		expect(rows).toBe(6);
		expect(dayLogs > 0).toBe(logs);
	});
});

/** The first day with a series still to play. */
function nextDay(state: SeasonSession) {
	const result = seasonDispatcher.query(
		{ id: 1, position: 0, state },
		{
			v: CONTRACT_VERSION,
			sessionId: 1,
			kind: "season.overview",
			params: {},
		},
	);
	if (!result.ok) throw new Error("overview");
	return (result.view as { day: number }).day;
}

// Plan 28, B3 (#808): a copy of the file is the career as it was, also with
// the user's series half drafted.
describe("a copy of a season's career file", () => {
	it("reads back the same state, with the user's series half drafted", async () => {
		const game = playSaved(season);
		const drafter = {
			query: game.query,
			send: (kind: string, payload: object) => {
				game.send(kind, payload);
				return [];
			},
		};
		for (let guard = 0; guard < 100 && !game.state().human; guard++) {
			const running = game.state().season;
			if (running?.pending)
				game.send("season.playSeries", { series: running.pending });
			else game.send("season.playDay", { day: nextDay(game.state()) });
		}
		for (let turn = 0; turn < 3; turn++) draftTurn(drafter, season.humanTeam);
		expect(game.state().human?.state.phase).toBe("draft");

		const copy = join(dir(), "copy.sqlite");
		await snapshotTo(file(), copy);
		const store = openCareer(copy);
		const loaded = store.load();
		store.close();
		expect(loaded).toEqual(game.store.load());
		const read = readSeason(loaded, content);
		expect(saveSeason(read).state).toBe(saveSeason(game.state()).state);
		game.store.close();
	});
});
