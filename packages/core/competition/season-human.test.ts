import { competitionFacts } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import {
	accepted,
	client,
	draftView,
	type Fact,
	factsOf,
	playHuman,
	schedule,
	season,
	teams,
} from "./season.fixtures";

const human = { ...season, humanTeam: "forge" };

function dayZero() {
	const core = client();
	accepted(core.send("season.create", human));
	const day = factsOf(core, "season.playDay", { day: 0 });
	return { core, day };
}

test("Q7: playDay leaves the user's series pending", () => {
	const { core, day } = dayZero();
	// The user's series opens day 0: nothing plays before it (#1035).
	expect(
		day.filter(({ type }) => type === "competition.seriesRecorded"),
	).toEqual([]);
	const pending = day.filter(
		({ type }) => type === "competition.seriesPending",
	);
	expect(pending).toHaveLength(1);
	expect(pending[0]).toMatchObject({ day: 0, competition: "league" });
	expect(pending[0]?.teams).toContain("forge");
	for (const fact of day.filter(({ type }) =>
		type.startsWith("competition."),
	)) {
		expect(competitionFacts.schema.safeParse(fact).success, fact.type).toBe(
			true,
		);
	}
	expect(schedule(core)).toMatchObject([{ day: 0, status: "ready" }]);
});

test("Q7: the day stays open until the user plays, and a repeat plays nothing twice", () => {
	const { core, day } = dayZero();
	const position = core.position();
	// A retry with the old position is answered from the first response.
	expect(
		core.send("season.playDay", { day: 0 }, position - day.length),
	).toMatchObject({ ok: true, facts: day });
	// A new command for the same day has nothing left to play.
	expect(core.send("season.playDay", { day: 0 })).toMatchObject({
		ok: false,
		error: { code: "wrong-action" },
	});
	expect(core.send("season.playDay", { day: 1 })).toMatchObject({ ok: false });
	expect(core.position()).toBe(position);
});

test("Q7: the user's team must be one of the teams", () => {
	const core = client();
	expect(
		core.send("season.create", { ...season, humanTeam: "nobody" }),
	).toMatchObject({ ok: false, error: { code: "invalid-format" } });
});

test("Q8: playSeries rejects a series that is not pending", () => {
	const { core } = dayZero();
	const position = core.position();
	expect(core.send("season.playSeries", { series: "nope" })).toMatchObject({
		ok: false,
		error: { code: "unknown-series" },
	});
	expect(core.position()).toBe(position);
	const fresh = client();
	accepted(fresh.send("season.create", human));
	expect(fresh.send("season.playSeries", { series: "any" })).toMatchObject({
		ok: false,
	});
});

test("Q8: the user's series is played with the draft flow and recorded like the AI's", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	const facts = playHuman(core, slot?.id as string);
	const started = facts[0] as Fact;
	const ai = started.ai as unknown[];
	expect(started.type).toBe("series.started");
	expect([...ai].sort()).toEqual(["coach", null].sort());
	expect(ai[(started.teams as string[]).indexOf("forge")]).toBeNull();
	// Its rival's decisions stay in the log, unlike an AI series' (#1750).
	expect(started.pool).not.toHaveLength(0);
	expect(facts.map(({ type }) => type)).toContain("ai.decided");
	const recorded = facts.find(
		({ type }) => type === "competition.seriesRecorded",
	) as Fact;
	expect(recorded).toMatchObject({
		type: "competition.seriesRecorded",
		competition: "league",
		day: 0,
		tiebreaker: false,
	});
	expect(competitionFacts.schema.safeParse(recorded).success).toBe(true);
	const finished = facts.find(({ type }) => type === "series.finished");
	expect(finished).toBeDefined();
	expect(recorded.winner).toBe(finished?.winner);
	expect(schedule(core)).toMatchObject([
		{ status: "played", winner: recorded.winner, score: recorded.score },
	]);
	const summary = core.query("season.seriesSummary", { series: slot?.id });
	expect(summary).toMatchObject({ ok: true });
	// The rest of the day plays with the next playDay (#1035).
	expect(facts.map(({ type }) => type)).not.toContain(
		"competition.stageFinished",
	);
	expect(core.send("season.playSeries", { series: slot?.id })).toMatchObject({
		ok: false,
	});
});

test("Q8: same seed and same decisions give the same log of facts", () => {
	const logs = [0, 1].map(() => {
		const { core, day } = dayZero();
		const [slot] = schedule(core);
		return [...day, ...playHuman(core, slot?.id as string)];
	});
	expect(logs[1]).toEqual(logs[0]);
	expect(logs[0]?.map(({ type }) => type)).toContain(
		"competition.seriesRecorded",
	);
});

test("series use the competition's fearless mode, hard by default", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	const facts = playHuman(core, slot?.id as string);
	expect(facts[0]).toMatchObject({ fearless: "hard", timer: false });
	const ai = factsOf(core, "season.playDay", { day: 0 }).find(
		({ type }) => type === "series.started",
	);
	expect(ai).toMatchObject({ fearless: "hard", timer: false });
	const soft = client();
	const [first] = season.competitions;
	accepted(
		soft.send("season.create", {
			...season,
			competitions: [{ ...first, fearless: "soft" }],
		}),
	);
	expect(
		factsOf(soft, "season.playDay", { day: 0 }).find(
			({ type }) => type === "series.started",
		),
	).toMatchObject({ fearless: "soft" });
});

test("season.playSeries passes the timer setting of the app", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	const started = factsOf(core, "season.playSeries", {
		series: slot?.id,
		timer: true,
	});
	expect(started[0]).toMatchObject({ type: "series.started", timer: true });
});

test("U10: the finished series stays readable on the season until the next one starts", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	const facts = playHuman(core, slot?.id as string);
	const games = facts.filter(({ type }) => type === "game.finished").length;
	// The result screen of the flow reads the series without its id.
	expect(draftView(core)).toMatchObject({ phase: "over" });
	expect(core.query("series.summary", {})).toMatchObject({ ok: true });
	expect(core.query("match.view", { game: games })).toMatchObject({ ok: true });
	// Its commands are closed: the draft flow cannot go on with it.
	expect(core.send("draft.ai", {})).toMatchObject({ ok: false });
});

test("#763: pickRecords counts the competition's games played before the user's series", () => {
	const fresh = client();
	accepted(fresh.send("season.create", human));
	const [first] = schedule(fresh);
	// Nothing played yet: no record at all, never a 0-0.
	expect(fresh.query("competition.pickRecords", { series: first?.id })).toEqual(
		{ ok: true, view: { champions: [], players: [] } },
	);

	// Shoal's series is the second of day 0, after one of the AI.
	const core = client();
	accepted(core.send("season.create", { ...season, humanTeam: "shoal" }));
	const day = factsOf(core, "season.playDay", { day: 0 });
	const slot = day.find(({ type }) => type === "competition.seriesPending");
	expect(slot?.teams).toContain("shoal");
	const champions = new Map<string, { won: number; lost: number }>();
	const players = new Map<string, { won: number; lost: number }>();
	const add = (map: typeof champions, key: string, won: boolean) => {
		const row = map.get(key) ?? { won: 0, lost: 0 };
		row[won ? "won" : "lost"] += 1;
		map.set(key, row);
	};
	for (const fact of day.filter(({ type }) => type === "match.ended")) {
		const lines = fact.players as {
			team: string;
			player: string;
			champion: string;
		}[];
		for (const { team, player, champion } of lines) {
			add(champions, champion, team === fact.winner);
			add(players, `${player} ${champion}`, team === fact.winner);
		}
	}
	expect(champions.size).toBe(10);
	const result = core.query("competition.pickRecords", {
		series: slot?.series,
	});
	expect(result).toMatchObject({ ok: true });
	const view = (result as { view: Record<string, Record<string, unknown>[]> })
		.view;
	expect(
		new Map(
			view.champions?.map(({ champion, won, lost }) => [
				champion,
				{ won, lost },
			]),
		),
	).toEqual(champions);
	expect(
		new Map(
			view.players?.map(({ player, champion, won, lost }) => [
				`${player} ${champion}`,
				{ won, lost },
			]),
		),
	).toEqual(players);
	expect(
		core.query("competition.pickRecords", { series: "nope" }),
	).toMatchObject({ ok: false, error: { code: "unknown-series" } });
});

test("E6: after the user's series, the draft flow stays on the season", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	playHuman(core, slot?.id as string);
	const position = core.position();
	// Finished and the next not started: the same handler as during the series.
	expect(core.send("draft.ai", {})).toEqual({
		ok: false,
		error: { code: "wrong-action", params: { expected: "season.playSeries" } },
	});
	expect(core.send("series.start", {})).toEqual({
		ok: false,
		error: { code: "invalid-command", params: { path: "kind" } },
	});
	expect(core.position()).toBe(position);
});

test("E6: before any series of the user, the draft flow is the season's", () => {
	const { core } = dayZero();
	expect(core.send("draft.ai", {})).toEqual({
		ok: false,
		error: { code: "wrong-action", params: { expected: "season.playSeries" } },
	});
	expect(core.query("match.plan", {})).toEqual({
		ok: false,
		error: { code: "wrong-action", params: { expected: "season.playSeries" } },
	});
});

/** The facts as the core keeps them: without the position the log gives. */
const unplaced = (facts: readonly Fact[]) =>
	facts.map(({ position: _, ...fact }) => fact);

test("#816: seriesInPlay gives the user's series in play with its facts so far", () => {
	const { core } = dayZero();
	expect(core.query("season.seriesInPlay", {})).toEqual({
		ok: true,
		view: null,
	});
	const [slot] = schedule(core);
	const started = factsOf(core, "season.playSeries", { series: slot?.id });
	expect(core.query("season.seriesInPlay", {})).toEqual({
		ok: true,
		view: { series: slot?.id, facts: unplaced(started) },
	});
	// One more step of the draft flow joins the series' facts.
	const turn = draftView(core).turn;
	const step =
		turn?.team === "forge" && turn.action === "side"
			? factsOf(core, "side.choose", {
					team: "forge",
					choice: turn.options?.[0],
				})
			: factsOf(core, "draft.ai", {});
	expect(core.query("season.seriesInPlay", {})).toMatchObject({
		view: { series: slot?.id, facts: unplaced([...started, ...step]) },
	});
});

test("#816: once the user's series is over, none is in play", () => {
	const { core } = dayZero();
	const [slot] = schedule(core);
	playHuman(core, slot?.id as string);
	expect(core.query("season.seriesInPlay", {})).toEqual({
		ok: true,
		view: null,
	});
});

test("#1035: playDay stops at the user's series and plays none after it that day", () => {
	for (const { id: team } of teams) {
		const core = client();
		accepted(core.send("season.create", { ...season, humanTeam: team }));
		const all = core.query("competition.schedule", {});
		if (!("view" in all)) throw new Error("no schedule");
		const today = (all.view as { day: number; teams: string[] }[]).filter(
			({ day }) => day === 0,
		);
		const mine = today.findIndex(({ teams }) => teams.includes(team));
		expect(mine).toBeGreaterThanOrEqual(0);

		const day = factsOf(core, "season.playDay", { day: 0 });
		const recorded = day
			.filter(({ type }) => type === "competition.seriesRecorded")
			.map(({ teams }) => teams);
		expect(recorded, team).toEqual(
			today.slice(0, mine).map(({ teams }) => teams),
		);
	}
});

test("#1035: after the user's series, the next playDay plays the rest of that day", () => {
	const { core, day } = dayZero();
	expect(day.some(({ type }) => type === "competition.seriesRecorded")).toBe(
		false,
	);
	const [slot] = schedule(core);
	playHuman(core, slot?.id as string);

	const rest = factsOf(core, "season.playDay", { day: 0 });
	const recorded = rest.filter(
		({ type }) => type === "competition.seriesRecorded",
	);
	expect(recorded).toHaveLength(1);
	expect(recorded[0]).toMatchObject({ day: 0 });
	expect(recorded[0]?.teams).not.toContain("forge");
	expect(rest.map(({ type }) => type)).toContain("competition.stageFinished");
	expect(core.query("season.overview", {})).toMatchObject({
		ok: true,
		view: { day: null },
	});
});

test("#1035: the stage of the user's pending series is live, even with nothing played", () => {
	const { core } = dayZero();
	const overview = core.query("season.overview", {}) as {
		view: { competitions: { stages: { stage: string; status: string }[] }[] };
	};
	expect(overview.view.competitions[0]?.stages[0]).toMatchObject({
		stage: "split",
		status: "live",
	});
});

/** Plays the user's pending series with their coach in every turn. */
function handOver(core: ReturnType<typeof client>, series: string) {
	const facts = factsOf(core, "season.playSeries", { series });
	while (!facts.some(({ type }) => type === "competition.seriesRecorded")) {
		const { turn, phase } = draftView(core);
		const mine = turn?.team === "forge";
		if (mine && (turn.action === "ban" || turn.action === "pick")) {
			const advice = core.query("draft.advice", {});
			expect(advice).toMatchObject({
				ok: true,
				view: { team: "forge", action: turn.action },
			});
			expect(advice).not.toHaveProperty("view.assistant");
			expect(advice).toHaveProperty("view.options.length", 3);
		}
		facts.push(
			...(phase === "result"
				? factsOf(core, "match.play", {})
				: factsOf(core, "draft.ai", mine ? { coach: true } : {})),
		);
	}
	return facts;
}

test("plan 59, N3: handing the series over to the coach records the one «Simular» does", () => {
	const played = dayZero().core;
	const simulated = dayZero().core;
	const [slot] = schedule(played);
	const series = slot?.id as string;
	const facts = handOver(played, series);
	const delegated = factsOf(simulated, "season.simulateSeries", { series });
	const ofType = (all: Fact[], kind: string) =>
		unplaced(all.filter(({ type }) => type === kind));
	// Only the draft played on the board tells its reasons; «Simular» no longer
	// keeps them (#1750).
	for (const type of ["ai.sideDecided", "ai.decided"])
		expect(ofType(facts, type).length, type).toBeGreaterThan(0);
	for (const type of [
		"side.chosen",
		"draft.banned",
		"draft.picked",
		"match.ended",
		"competition.seriesRecorded",
	]) {
		expect(ofType(facts, type).length, type).toBeGreaterThan(0);
		expect(ofType(facts, type), type).toEqual(ofType(delegated, type));
	}
});

test("plan 59, N7: there is no advice without a series of the user", () => {
	const { core } = dayZero();
	expect(core.query("draft.advice", {})).toEqual({
		ok: false,
		error: { code: "wrong-action", params: { expected: "season.playSeries" } },
	});
});

test("#1783: the pending series tells its preview before and after it starts, and no other does", () => {
	const { core } = dayZero();
	const series = schedule(core)[0]?.id as string;
	const preview = (params: object) => core.query("match.preview", params);
	const before = preview({ series });
	expect(before).toMatchObject({
		ok: true,
		view: { teams: [{ id: "forge" }, {}] },
	});
	// Asking starts nothing: no series is in play yet.
	expect(preview({})).toMatchObject({ ok: false });
	expect(preview({ series: "nope" })).toMatchObject({ ok: false });

	accepted(core.send("season.playSeries", { series }));
	expect(preview({ series })).toEqual(before);
	expect(preview({})).toEqual(before);
	expect(preview({ series: "nope" })).toMatchObject({ ok: false });
});
