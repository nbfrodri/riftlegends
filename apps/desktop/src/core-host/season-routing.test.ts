import { expect, test } from "vitest";
import {
	draftView,
	factsOf,
	playHuman,
	schedule,
	season,
} from "../../../../packages/core/competition/season.fixtures";
import { createCoreHost } from "./host";

// The host sends each message to the module that owns its kind. The season's
// own behaviour is tested in the core (`packages/core/competition`, #656);
// these tests only check that the season gets what belongs to it.

function client() {
	const host = createCoreHost();
	const opened = host.receive({ id: 1, op: "open" }).result;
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

test("series.summary and match.view reach the season when they name its series", () => {
	const core = client();
	factsOf(core, "season.create", season);
	factsOf(core, "season.playDay", { day: 0 });
	const played = schedule(core).find(({ status }) => status === "played");
	expect(core.query("series.summary", { series: played?.id })).toMatchObject({
		ok: true,
	});
	expect(
		core.query("match.view", { series: played?.id, game: 1 }),
	).toMatchObject({ ok: true });
	// Without `series` the quick draft answers, with no series of its own.
	expect(core.query("series.summary", {})).not.toEqual(
		core.query("series.summary", { series: played?.id }),
	);
});
