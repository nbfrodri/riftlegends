import { competitionFacts, ROLES } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { accepted, client, season } from "./season.fixtures";

type Core = ReturnType<typeof client>;
type Fact = Record<string, unknown> & { type: string };

const human = { ...season, humanTeam: "forge" };
const factsOf = (core: Core, kind: string, payload: object): Fact[] =>
	(accepted(core.send(kind, payload)) as { facts: Fact[] }).facts;
const schedule = (core: Core) => {
	const result = core.query("competition.schedule", { team: "forge" });
	if (!("view" in result)) throw new Error("no schedule");
	return result.view as { id: string; day: number; status: string }[];
};
const draftView = (core: Core) => {
	const result = core.query("draft.view", {});
	if (!("view" in result)) throw new Error("no draft view");
	return result.view as {
		turn: { team: string; action: string; options?: string[] } | null;
		phase: string;
		blue: { team: string; picks: string[] };
		red: { team: string; picks: string[] };
		availability: { champion: string; status: string }[];
	};
};

/** The user's team picks the first free champion and takes the first side. */
function playHuman(core: Core, series: string): Fact[] {
	const facts = factsOf(core, "season.playSeries", { series });
	for (let guard = 0; guard < 400; guard++) {
		if (facts.some(({ type }) => type === "competition.seriesRecorded"))
			return facts;
		const view = draftView(core);
		const turn = view.turn;
		if (view.phase === "result") {
			facts.push(...factsOf(core, "match.play", {}));
		} else if (turn?.team !== "forge") {
			facts.push(...factsOf(core, "draft.ai", {}));
		} else if (turn.action === "side") {
			facts.push(
				...factsOf(core, "side.choose", {
					team: "forge",
					choice: turn.options?.[0],
				}),
			);
		} else if (turn.action === "ban") {
			facts.push(
				...factsOf(core, "draft.ban", { team: "forge", champion: null }),
			);
		} else if (turn.action === "pick") {
			const free = view.availability.find(({ status }) => status === "free");
			facts.push(
				...factsOf(core, "draft.pick", {
					team: "forge",
					champion: free?.champion,
				}),
			);
		} else {
			const mine = view.blue.team === "forge" ? view.blue : view.red;
			const roles = Object.fromEntries(
				ROLES.map((role, index) => [role, mine.picks[index]]),
			);
			facts.push(...factsOf(core, "draft.roles", { team: "forge", roles }));
		}
	}
	throw new Error("the series never ended");
}

function dayZero() {
	const core = client();
	accepted(core.send("season.create", human));
	const day = factsOf(core, "season.playDay", { day: 0 });
	return { core, day };
}

test("Q7: playDay plays the AI series and leaves the user's one pending", () => {
	const { core, day } = dayZero();
	const recorded = day.filter(
		({ type }) => type === "competition.seriesRecorded",
	);
	expect(recorded).toHaveLength(1);
	expect(recorded[0]?.teams).not.toContain("forge");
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
	const summary = core.query("series.summary", { series: slot?.id });
	expect(summary).toMatchObject({ ok: true });
	// The day is closed: with its last series played the stage is finished.
	expect(facts.map(({ type }) => type)).toContain("competition.stageFinished");
	expect(core.query("season.overview", {})).toMatchObject({
		ok: true,
		view: { day: null },
	});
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
	const { core, day } = dayZero();
	const ai = day.find(({ type }) => type === "series.started");
	expect(ai).toMatchObject({ fearless: "hard", timer: false });
	const [slot] = schedule(core);
	const facts = playHuman(core, slot?.id as string);
	expect(facts[0]).toMatchObject({ fearless: "hard", timer: false });
	const soft = client();
	const [first] = season.competitions;
	accepted(
		soft.send("season.create", {
			...human,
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

	const { core, day } = dayZero();
	const [slot] = schedule(core);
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
	const result = core.query("competition.pickRecords", { series: slot?.id });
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
