import { expect, test } from "vitest";
import {
	draftView,
	factsOf,
	playHuman,
	schedule,
	season,
} from "../../../../packages/core/competition/season.fixtures";
import { createCoreHost } from "./host";

// A season session sends every message to the season (plan 13, E2). The
// season's own behaviour is tested in the core (`packages/core/competition`,
// #656); these tests only check that the host gets it there.

function client() {
	const host = createCoreHost();
	const opened = host.receive({ id: 1, op: "open", module: "season" }).result;
	if (!("sessionId" in opened)) throw new Error("Session did not open");
	let position = 0;
	const request = (op: "send" | "query", kind: string, fields: object) =>
		host.receive({
			id: 2,
			op,
			body: JSON.stringify({
				v: 1,
				sessionId: opened.sessionId,
				kind,
				...fields,
			}),
		}).result;
	return {
		send(kind: string, payload: object) {
			const result = request("send", kind, {
				payload,
				expectedPosition: position,
			});
			if ("position" in result) position = result.position;
			return result;
		},
		query: (kind: string, params: object) => request("query", kind, { params }),
	};
}

test("the user's series runs the draft flow on the season and stays readable until the next one", () => {
	const core = client();
	factsOf(core, "season.create", { ...season, humanTeam: "forge" });
	factsOf(core, "season.playDay", { day: 0 });
	const [slot] = schedule(core);
	const facts = playHuman(core, slot?.id as string);
	expect(facts.map(({ type }) => type)).toContain("competition.seriesRecorded");
	expect(draftView(core)).toMatchObject({ phase: "over" });
	expect(core.query("series.summary", {})).toMatchObject({ ok: true });
	// Its commands are closed: the draft flow cannot go on with it.
	expect(core.send("draft.ai", {})).toMatchObject({ ok: false });
});

test("season.seriesSummary and season.matchView read a played series of the season", () => {
	const core = client();
	factsOf(core, "season.create", season);
	factsOf(core, "season.playDay", { day: 0 });
	const played = schedule(core).find(({ status }) => status === "played");
	expect(
		core.query("season.seriesSummary", { series: played?.id }),
	).toMatchObject({
		ok: true,
	});
	expect(
		core.query("season.matchView", { series: played?.id, game: 1 }),
	).toMatchObject({ ok: true });
	// The draft flow's query reads the user's series: there is none.
	expect(core.query("series.summary", {})).toEqual({
		ok: false,
		error: { code: "wrong-action", params: { expected: "season.playSeries" } },
	});
});

test("a season session answers the content queries of its screens with the host's content", () => {
	const core = client();
	expect(
		core.query("content.database", { content: "fictional" }),
	).toMatchObject({
		ok: true,
		view: {
			teams: expect.arrayContaining([expect.objectContaining({ id: "forge" })]),
		},
	});
	expect(core.query("series.options", { content: "fictional" })).toMatchObject({
		ok: true,
		view: { pool: expect.any(Array) },
	});
	expect(core.query("draft.champion", { champion: "nope" })).toEqual({
		ok: true,
		view: null,
	});
	// With no series of the user, the card reads the content the screens browse.
	const options = core.query("series.options", { content: "fictional" });
	const [first] = (options as { view: { pool: string[] } }).view.pool;
	for (const params of [
		{ champion: first },
		{ champion: first, content: "fictional" },
	])
		expect(core.query("draft.champion", params)).toMatchObject({
			ok: true,
			view: { id: first },
		});
});
