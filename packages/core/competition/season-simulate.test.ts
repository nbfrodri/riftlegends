import { expect, test } from "vitest";
import { type Core, core, type Fact, season } from "./season-human.fixtures";

// Plan 32, E5 (#695): «Simular» plays the user's pending series with the
// coaches of both teams and records it as the core records an AI series.

const recorded = ({ type }: Fact) => type === "competition.seriesRecorded";
const withForge = (fact: Fact) =>
	recorded(fact) && (fact.teams as string[]).includes("forge");

function pendingDay(): { client: Core; series: string } {
	const client = core();
	client.send("season.create", season);
	const pending = client
		.send("season.playDay", { day: 0 })
		.find(({ type }) => type === "competition.seriesPending");
	if (!pending) throw new Error("no pending series");
	return { client, series: pending.series as string };
}

test("E5: the pending series is played by the coaches and recorded like an AI series", () => {
	const { client, series } = pendingDay();
	const facts = client.send("season.simulateSeries", { series });
	const end = facts.findIndex(recorded);
	expect(facts[0]?.type).toBe("series.started");
	expect(facts[end]).toMatchObject({ day: 0, winner: expect.any(String) });

	// The same series in a season without a user team, where the AI plays it.
	const { humanTeam: _mine, ...aiSeason } = season;
	const ai = core();
	ai.send("season.create", aiSeason);
	const day = ai.send("season.playDay", { day: 0 });
	const at = day.findIndex(withForge);
	// Only the position in each session's log differs.
	const unplaced = (list: Fact[]) =>
		list.map(({ position: _at, ...fact }) => fact);
	expect(unplaced(day.slice(at - end, at + 1))).toEqual(
		unplaced(facts.slice(0, end + 1)),
	);

	const schedule = client.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string; status: string }[];
	expect(schedule.find(({ id }) => id === series)?.status).toBe("played");
	// The rest of the day plays next (#1035), and then the next day.
	expect(client.send("season.playDay", { day: 0 }).some(recorded)).toBe(true);
	expect(client.send("season.playDay", { day: 1 }).length).toBeGreaterThan(0);
});

test("E5: the simulated series is deterministic with its seed", () => {
	const once = pendingDay();
	const twice = pendingDay();
	expect(
		once.client.send("season.simulateSeries", { series: once.series }),
	).toEqual(
		twice.client.send("season.simulateSeries", { series: twice.series }),
	);
});

test("E5: without a pending series the command is rejected", () => {
	const fresh = core();
	expect(fresh.attempt("season.simulateSeries", { series: "x" })).toMatchObject(
		{
			ok: false,
			error: { code: "wrong-action", params: { expected: "season.create" } },
		},
	);
	fresh.send("season.create", season);
	const [first] = fresh.query("competition.schedule", {
		team: "forge",
	}) as unknown as { id: string }[];
	expect(
		fresh.attempt("season.simulateSeries", { series: first?.id as string }),
	).toMatchObject({
		ok: false,
		error: { code: "unknown-series", params: { series: first?.id } },
	});

	const { client, series } = pendingDay();
	client.send("season.simulateSeries", { series });
	expect(client.attempt("season.simulateSeries", { series })).toMatchObject({
		ok: false,
		error: { code: "unknown-series", params: { series } },
	});
});

test("E5: the user's series that is on cannot be simulated", () => {
	const { client, series } = pendingDay();
	client.send("season.playSeries", { series, timer: false });
	expect(client.attempt("season.simulateSeries", { series })).toMatchObject({
		ok: false,
		error: { code: "wrong-action", params: { expected: "draft" } },
	});
});
