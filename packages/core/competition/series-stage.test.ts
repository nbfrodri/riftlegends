import {
	type Competition,
	competitionCommands,
	parseCommand,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { packagedDraftContent, packagedMatchContent } from "../content";
import lck from "../content/real/formats/lck.json";
import lec from "../content/real/formats/lec.json";
import lpl from "../content/real/formats/lpl.json";
import msi from "../content/real/formats/msi.json";
import worlds from "../content/real/formats/worlds.json";
import { seriesCommands } from "../draft/series";
import { openSession } from "../server/dispatcher";
import { lazy } from "../test/lazy";
import { CONTENT_VERSION } from "../version";
import { bracketFor } from "./bracket";
import {
	type SeasonSession,
	seasonDispatcher,
	seasonStateWith,
} from "./handlers";
import { slotSeries } from "./season-play";
import { startSeasonSeries } from "./season-series";
import { projectSchedule } from "./season-views";
import { seriesStage } from "./series-stage";
import { stageKey } from "./stage-model";

/** The stage a series of `fixture` in `stage` of a real format plays under. */
const stageOf = (format: unknown, stage: string, fixture: string) => {
	const competition = format as Competition;
	const found = competition.stages.find(({ id }) => id === stage);
	if (!found) throw new Error(`No stage ${stage}`);
	return seriesStage(competition.kind, bracketFor(found.play), fixture);
};

describe("seriesStage", () => {
	it("is regular in a league stage without a bracket", () => {
		expect(stageOf(lec, "summer", "1-1")).toBe("regular");
		expect(stageOf(lck, "cup-groups", "1-1")).toBe("regular");
	});

	it("is the final only in the grand final of a league's playoffs", () => {
		expect(stageOf(lec, "summer-playoffs", "GF")).toBe("final");
		expect(stageOf(lec, "summer-playoffs", "U1-1")).toBe("playoffs");
		expect(stageOf(lec, "summer-playoffs", "L1-1")).toBe("playoffs");
		expect(stageOf(lpl, "grand-finals", "GF")).toBe("final");
	});

	it("leaves brackets that crown nobody as playoffs", () => {
		// One-series play-in steps, LPL ladders and Road to MSI feed other stages.
		expect(stageOf(lck, "cup-playin-r1-1", "U1-1")).toBe("playoffs");
		expect(stageOf(lpl, "split-1-ladder-a", "L2-1")).toBe("playoffs");
		expect(stageOf(lck, "road-to-msi", "L2-1")).toBe("playoffs");
	});

	it("is the final in the last round of a single elimination and in a reset", () => {
		const single = bracketFor({ type: "singleElim", size: 4, bestOf: [3, 5] });
		const last = single?.matches.at(-1)?.id as string;
		const first = single?.matches[0]?.id as string;
		expect(seriesStage("league", single, last)).toBe("final");
		expect(seriesStage("league", single, first)).toBe("playoffs");
		const withReset = bracketFor({
			type: "doubleElim",
			size: 4,
			upper: [3, 3],
			lower: [3, 3],
			drop: [[0, 0], [1]],
			lowerSeeds: [],
			grandFinal: 5,
			reset: true,
		});
		expect(seriesStage("league", withReset, "RS")).toBe("final");
	});

	it("is international in every series of an international competition", () => {
		expect(stageOf(msi, "bracket", "GF")).toBe("international");
		expect(stageOf(msi, "playin", "U1-1")).toBe("international");
		expect(stageOf(worlds, "swiss", "swiss-1-1")).toBe("international");
	});
});

describe("the stage of a season series", () => {
	type Session = ReturnType<typeof openSession<SeasonSession>>;
	const teams = ["forge", "shoal", "breakwater", "sunspoke"].map(
		(id, rank) => ({
			id,
			competition: "league",
			region: "region",
			rank: 1 + rank,
		}),
	);
	const window = (startWeek: number) => ({
		startWeek,
		weeks: 1,
		matchDays: 7,
		maxSeriesPerDay: 4,
	});
	const season = {
		year: 2026,
		seed: 7,
		teams,
		competitions: [
			{
				id: "league",
				kind: "league",
				verified: false,
				tiebreakerBestOf: 1,
				fearless: "off",
				tiebreak: ["seriesWins", "gameDiff", "headToHead", "draw"],
				stages: [
					{
						id: "split",
						window: window(0),
						entrants: { kind: "fixed", teams: teams.map(({ id }) => id) },
						play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
					},
					{
						id: "playoffs",
						window: window(2),
						entrants: { kind: "standing", stage: "split", from: 1, to: 4 },
						play: { type: "singleElim", size: 4, bestOf: [1, 1] },
					},
				],
			},
		],
	};

	const send = (session: Session, kind: string, payload: object): Session => {
		const parsed = parseCommand(competitionCommands, {
			v: 1,
			sessionId: 1,
			kind,
			expectedPosition: session.position,
			payload,
		});
		if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
		const handled = seasonDispatcher.handle(session, parsed.command);
		if (!handled.response.ok)
			throw new Error(JSON.stringify(handled.response.error));
		return handled.session;
	};
	const pending = ({ state }: Session) =>
		state.season &&
		projectSchedule(state.season).find(({ status }) => status !== "played");
	/** The season after its split, before any playoff series; shared, as it takes most of the time of the tests (#1950). */
	const splitPlayed = lazy(() => {
		let session = send(
			openSession<SeasonSession>(
				1,
				seasonStateWith(function* () {
					yield {
						content: packagedDraftContent,
						match: packagedMatchContent,
						version: CONTENT_VERSION,
					};
				}),
			),
			"season.create",
			season,
		);
		for (
			let next = pending(session);
			next?.stage === "split";
			next = pending(session)
		)
			session = send(session, "season.playDay", { day: next.day });
		return session;
	});

	it("records no playoff series while the split is played", () => {
		const records = [...(splitPlayed().state.season?.records.values() ?? [])];
		expect(records.map((r) => [r.stage, r.seriesStage])).toEqual(
			Array.from({ length: 6 }, () => ["split", "regular"]),
		);
	});

	it("records each series with the stage its mental layer played", () => {
		let session = splitPlayed();
		for (let guard = 0; guard < 60; guard++) {
			const next = pending(session);
			if (!next) break;
			session = send(session, "season.playDay", { day: next.day });
		}
		const records = [...(session.state.season?.records.values() ?? [])];
		const stages = records.map((r) => [r.stage, r.seriesStage]);
		expect(stages.filter(([s]) => s === "split")).toHaveLength(6);
		expect(
			new Set(stages.filter(([s]) => s === "split").map(([, m]) => m)),
		).toEqual(new Set(["regular"]));
		expect(stages.filter(([s]) => s === "playoffs").map(([, m]) => m)).toEqual([
			"playoffs",
			"playoffs",
			"final",
		]);
		// #1297: game 1's priority is the better seed's in a bracket, drawn in a league.
		const by = (stage: string) =>
			new Set(
				records
					.filter((r) => r.stage === stage)
					.map((r) => r.fixture.priorityBy ?? "draw"),
			);
		expect(by("split")).toEqual(new Set(["draw"]));
		expect(by("playoffs")).toEqual(new Set(["seed"]));
	});

	it("#1297: a bracket series saved without its priority origin still plays from the seed", () => {
		const running = splitPlayed().state.season;
		const slot = pending(splitPlayed());
		if (!running || !slot) throw new Error("no playoffs");
		expect(slot.stage).toBe("playoffs");
		// A save from before #1297 stored its bracket fixtures without `priorityBy`.
		const key = stageKey(slot);
		const progress = running.stages.get(key);
		if (!progress) throw new Error("no playoffs progress");
		const stages = new Map(running.stages).set(key, {
			...progress,
			fixtures: progress.fixtures.map(
				({ priorityBy: _, ...fixture }) => fixture,
			),
		});
		const old = { ...running, stages };
		expect(slotSeries(old, slot)?.fixture).toMatchObject({
			priorityBy: "seed",
		});
	});

	it("#1297: starts a bracket series with the seed as game 1's reason", () => {
		const started = startSeasonSeries(
			{ content: packagedDraftContent, match: packagedMatchContent },
			{
				id: "U1-1",
				teams: ["forge", "shoal"],
				round: 1,
				bestOf: 3,
				priority: "forge",
				priorityBy: "seed",
			},
			11,
			{ fearless: "off", human: "forge", stage: "playoffs" },
		);
		if (!started.ok) throw new Error("not started");
		const chosen = seriesCommands["side.choose"](started.state, {
			team: "forge",
			choice: "blue",
		});
		expect(chosen.ok && chosen.facts[0]).toMatchObject({
			type: "side.chosen",
			game: 1,
			by: "seed",
		});
	});

	it("starts the series with that stage", () => {
		const started = startSeasonSeries(
			{ content: packagedDraftContent, match: packagedMatchContent },
			{
				id: "GF",
				teams: ["forge", "shoal"],
				round: 1,
				bestOf: 3,
				priority: "forge",
			},
			11,
			{ fearless: "off", stage: "final" },
		);
		expect(started.ok && started.state.config?.stage).toBe("final");
	});
});
