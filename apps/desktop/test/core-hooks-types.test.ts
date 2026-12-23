import {
	CONTRACT_VERSION,
	type ModuleCatalogs,
	type oddsQueries,
	type QueryViews,
} from "@rift-legends/contracts";
import {
	debugDispatcher,
	draftDispatcher,
	seasonDispatcher,
} from "@rift-legends/core";
import { describe, expectTypeOf, test } from "vitest";
import {
	useCoreCommand,
	useCoreQueries,
	useCoreQuery,
} from "../src/renderer/core";

// Types only (plan 13, T3 and T4): the hooks are never called, so the
// functions that would call them are declared and never run.

const v = CONTRACT_VERSION;
const sessionId = 1;
const options = { affectedBy: () => false };

describe("useCoreQuery (T3)", () => {
	test("gives the view of its kind without a hand-written generic", () => {
		const overview = () =>
			useCoreQuery(
				{ v, kind: "season.overview", sessionId, params: {} },
				options,
			);
		expectTypeOf<ReturnType<typeof overview>["data"]>().toEqualTypeOf<
			QueryViews["season.overview"] | undefined
		>();
	});

	test("keeps a view that can be null", () => {
		const standings = () =>
			useCoreQuery(
				{
					v,
					kind: "competition.standings",
					sessionId,
					params: { competition: "lec", stage: "groups" },
				},
				options,
			);
		expectTypeOf<ReturnType<typeof standings>["data"]>().toEqualTypeOf<
			QueryViews["competition.standings"] | undefined
		>();
	});

	test("rejects the params of another kind", () => {
		const wrong = () =>
			useCoreQuery(
				// @ts-expect-error `team.profile` takes a team, not a competition.
				{ v, kind: "team.profile", sessionId, params: { competition: "lec" } },
				options,
			);
		expectTypeOf(wrong).toBeFunction();
	});

	test("rejects a kind that no catalog has", () => {
		const unknown = () =>
			useCoreQuery(
				// @ts-expect-error no catalog declares `season.nothing`.
				{ v, kind: "season.nothing", sessionId, params: {} },
				options,
			);
		expectTypeOf(unknown).toBeFunction();
	});

	test("useCoreQueries gives the view of its kind to each result", () => {
		const games = () =>
			useCoreQueries(
				[1, 2].map((game) => ({
					v,
					kind: "match.view",
					sessionId,
					params: { game },
				})),
			);
		expectTypeOf<ReturnType<typeof games>[number]["data"]>().toEqualTypeOf<
			QueryViews["match.view"] | undefined
		>();
	});
});

describe("useCoreCommand (T4)", () => {
	test("accepts the kinds of its module's catalog with their payload", () => {
		const play = () =>
			useCoreCommand("season").mutate({
				v,
				kind: "season.playDay",
				sessionId,
				expectedPosition: 0,
				payload: { day: 0 },
			});
		expectTypeOf(play).toBeFunction();
	});

	test("rejects a kind of another module's catalog", () => {
		const tick = () =>
			useCoreCommand("season").mutate({
				v,
				// @ts-expect-error `debug.tick` is in the debug catalog only.
				kind: "debug.tick",
				sessionId,
				expectedPosition: 0,
				payload: {},
			});
		expectTypeOf(tick).toBeFunction();
	});

	test("rejects a payload of another kind", () => {
		const play = () =>
			useCoreCommand("season").mutate({
				v,
				kind: "season.playDay",
				sessionId,
				expectedPosition: 0,
				// @ts-expect-error `season.playDay` takes a day, not a series.
				payload: { series: "lec-1" },
			});
		expectTypeOf(play).toBeFunction();
	});

	test("each module's catalogs are the ones its dispatcher and host run", () => {
		expectTypeOf(draftDispatcher.catalogs.commands.kinds).toEqualTypeOf<
			ModuleCatalogs["quick"]["commands"]
		>();
		expectTypeOf<
			typeof draftDispatcher.catalogs.queries.kinds & typeof oddsQueries.kinds
		>().toEqualTypeOf<ModuleCatalogs["quick"]["queries"]>();
		expectTypeOf(seasonDispatcher.catalogs.commands.kinds).toEqualTypeOf<
			ModuleCatalogs["season"]["commands"]
		>();
		expectTypeOf<
			typeof seasonDispatcher.catalogs.queries.kinds & typeof oddsQueries.kinds
		>().toEqualTypeOf<ModuleCatalogs["season"]["queries"]>();
		expectTypeOf(debugDispatcher.catalogs.commands.kinds).toEqualTypeOf<
			ModuleCatalogs["debug"]["commands"]
		>();
		expectTypeOf(debugDispatcher.catalogs.queries.kinds).toEqualTypeOf<
			ModuleCatalogs["debug"]["queries"]
		>();
	});
});
