import type { SeasonStop } from "@rift-legends/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { useSeasonAdvance } from "../src/renderer/competition/advance";
import { CoreProvider } from "../src/renderer/core";
import { mySeries } from "../src/renderer/settings/my-series";
import type { CoreApi, CoreCommand, CoreFact } from "../src/shared/bridge";
import { closeDrawAndFlush } from "./close-draw";

// Plan 14, A1 to A4 (#815): «Continuar» plays the career day after day, a few
// series at a time, until the next stop: a draw, a board verdict, the user's
// series or the end of the season. Several stops of one day come together,
// in that order.

afterEach(cleanup);
beforeEach(() => {
	localStorage.clear();
	mySeries.set("stop");
});

interface At {
	readonly day: number;
	readonly batch: number;
}

interface Script {
	/** Draws by `competition/stage` and the batch that makes them known. */
	readonly draws?: Readonly<Record<string, At>>;
	/** Batches whose facts close the same block with a board verdict. */
	readonly verdicts?: readonly At[];
	/** Batches in which a player of the user's asks for something. */
	readonly requests?: readonly At[];
	/** What of the market waits for the user, by day. */
	readonly market?: Readonly<Record<number, readonly SeasonStop[]>>;
	/** A player asks once the core plays the user's series, which ends its day. */
	readonly asksAfterMine?: boolean;
	/** The day of the user's series: its last batch leaves it waiting. */
	readonly mine?: number;
	/** Without a club: an offer of this batch is answered before the next. */
	readonly offer?: At;
	/** The batch from which the MSI's extra places at Worlds are known. */
	readonly places?: At & { readonly mine: boolean };
	/** Without a club at the start of this day's season: the career ends. */
	readonly ends?: number;
	/** The career was reopened with the user's series already waiting. */
	readonly waiting?: boolean;
}

const BATCHES = 2;
const LAST_DAY = 6;

const verdict = (position: number) => ({
	type: "career.objectiveResolved",
	position,
	objective: "rift-league",
	met: true,
	placement: 2,
});

/**
 * A career's season of one competition, two batches a day: a play-in from day
 * 0 to 2 and a bracket from day 3 to 6.
 */
function scriptedCore({
	draws = {},
	verdicts = [],
	requests = [],
	market,
	asksAfterMine,
	mine,
	offer,
	places,
	ends,
	waiting,
}: Script) {
	let day = 0;
	let batch = 0;
	let position = 0;
	let held = waiting ?? false;
	const reached = (at: At) =>
		day > at.day || (day === at.day && batch >= at.batch);
	const stage = (id: string, startDay: number, endDay: number) => ({
		stage: id,
		play: "singleElim",
		status: day > endDay ? "finished" : day >= startDay ? "live" : "pending",
		startDay,
		endDay,
	});
	const overview = () => ({
		year: 2026,
		day: day > LAST_DAY ? null : day,
		...(market?.[day] && { stops: market[day] }),
		competitions: [
			{
				id: "msi",
				status: day > LAST_DAY ? "finished" : "live",
				stages: [stage("playIn", 0, 2), stage("bracket", 3, LAST_DAY)],
				draws: Object.entries(draws).map(([key, at]) => ({
					stage: key.split("/")[1],
					stages: [key.split("/")[1]],
					status: reached(at) ? "ready" : "waiting",
				})),
			},
			{
				id: "worlds",
				status: "pending",
				stages: [],
				draws: [],
				...(places &&
					reached(places) && {
						extraPlaces: {
							by: "msi",
							leagues: [
								{ league: "LCK", champion: true, places: 4, mine: places.mine },
							],
						},
					}),
			},
		],
	});
	const schedule = () => [
		{
			id: "s9",
			competition: "msi",
			stage: "playIn",
			day,
			teams: ["forge", "gen"],
			status: "ready",
		},
	];
	const nextDay = () => {
		day += 1;
		batch = 0;
	};
	const api = {
		open: vi.fn(async () => ({ ok: true as const, sessionId: 1 })),
		send: vi.fn(async (command: CoreCommand) => {
			await new Promise((resolve) => setTimeout(resolve, 0));
			if (command.kind === "season.simulateSeries") {
				held = false;
				nextDay();
				position += 1;
				const asked = { type: "player.requested", position, player: "top" };
				return {
					ok: true as const,
					position,
					facts: asksAfterMine ? [asked] : [],
				};
			}
			if (command.kind !== "season.playDay") throw new Error(command.kind);
			if (held)
				return {
					ok: false as const,
					error: {
						code: "wrong-action" as const,
						params: { expected: "season.playSeries" },
					},
				};
			if (offer && reached(offer))
				return {
					ok: false as const,
					error: {
						code: "wrong-action" as const,
						params: { expected: "career.acceptOffer" },
					},
				};
			position += 1;
			if (ends === day)
				return {
					ok: true as const,
					position,
					facts: [{ type: "career.ended", position, reason: "unemployed" }],
				};
			batch += 1;
			const facts: CoreFact[] = verdicts.some(
				(at) => at.day === day && at.batch === batch,
			)
				? [verdict(position)]
				: [];
			if (requests.some((at) => at.day === day && at.batch === batch))
				facts.push({ type: "player.requested", position, player: "top" });
			if (batch === BATCHES && mine === day) {
				held = true;
				facts.push({
					type: "competition.seriesPending",
					position,
					series: "s9",
					teams: ["forge", "gen"],
				});
			} else if (batch === BATCHES) nextDay();
			return { ok: true as const, position, facts };
		}),
		end: async () => ({ ok: true as const }),
		query: vi.fn(async (query: { kind: string }) => ({
			ok: true as const,
			view: query.kind === "competition.schedule" ? schedule() : overview(),
		})),
		subscribe: () => () => {},
	} satisfies CoreApi;
	const played = () =>
		api.send.mock.calls.flatMap(([command]) =>
			command.kind === "season.playDay"
				? [(command.payload as { day: number }).day]
				: [],
		);
	return { api, played };
}

function advance(api: CoreApi, now?: () => number) {
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>
			<CoreProvider api={api}>{children}</CoreProvider>
		</QueryClientProvider>
	);
	return renderHook(
		() =>
			useSeasonAdvance(
				{ sessionId: 1, position: { current: 0 } },
				undefined,
				now,
			),
		{ wrapper },
	);
}

async function next(hook: ReturnType<typeof advance>) {
	let stops: unknown;
	await act(async () => {
		stops = await hook.result.current.start("stop");
	});
	return stops;
}

describe("A1: «Continuar» plays until the next stop", () => {
	test("a board verdict stops it once its day is closed", async () => {
		const { api, played } = scriptedCore({
			verdicts: [{ day: 2, batch: 1 }],
		});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["meeting"]);
		expect(played()).toEqual([0, 0, 1, 1, 2, 2]);
		expect(hook.result.current.run).toBeNull();
		expect(hook.result.current.busy).toBe(false);
	});

	test("what a player asks for stops it once its day is closed (plan 17, R1 to R3)", async () => {
		const { api, played } = scriptedCore({ requests: [{ day: 1, batch: 1 }] });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["requests"]);
		expect(played()).toEqual([0, 0, 1, 1]);
		// It has been told: the next one goes on.
		expect(await next(hook)).toEqual(["end"]);
	});

	test("a request on the day of the user's series comes with it", async () => {
		const { api } = scriptedCore({ requests: [{ day: 1, batch: 2 }], mine: 1 });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["requests", "series"]);
	});

	test("a request that follows the user's simulated series stops it", async () => {
		mySeries.set("simulate");
		const { api, played } = scriptedCore({ asksAfterMine: true, mine: 1 });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["requests"]);
		expect(played()).toEqual([0, 0, 1, 1]);
	});

	describe("what of the market waits for the user (plan 17, P8 and P9)", () => {
		const offer = { kind: "offer", id: "o1/0" } as const;
		const due = { kind: "due", id: "o1/0" } as const;

		test("what is new stops it once, and goes on while it still waits", async () => {
			const { api, played } = scriptedCore({
				market: { 2: [offer], 3: [offer], 4: [offer] },
			});
			const hook = advance(api);
			expect(await next(hook)).toEqual(["market"]);
			expect(played()).toEqual([0, 0, 1, 1]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("the last day to answer stops it again", async () => {
			const { api, played } = scriptedCore({
				market: { 2: [offer], 3: [offer, due] },
			});
			const hook = advance(api);
			await next(hook);
			expect(await next(hook)).toEqual(["market"]);
			expect(played()).toEqual([0, 0, 1, 1, 2, 2]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("what lapses on the day it starts from stops it before it plays", async () => {
			const { api, played } = scriptedCore({ market: { 0: [offer, due] } });
			const hook = advance(api);
			expect(await next(hook)).toEqual(["market"]);
			expect(played()).toEqual([]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("what does not lapse yet does not hold it where it starts", async () => {
			const { api } = scriptedCore({ market: { 0: [offer] } });
			expect(await next(advance(api))).toEqual(["end"]);
		});

		test("the market that opens where it starts holds it once", async () => {
			const { api, played } = scriptedCore({
				market: { 0: [{ kind: "opens", id: "0" }] },
			});
			const hook = advance(api);
			expect(await next(hook)).toEqual(["market"]);
			expect(played()).toEqual([]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("it tells what is new of each stop, until it is closed", async () => {
			const opens = { kind: "opens", id: "0" } as const;
			const { api } = scriptedCore({
				market: { 0: [opens, offer], 2: [offer, due], 3: [offer] },
			});
			const hook = advance(api);
			const news = () => hook.result.current.market;
			expect(news()).toEqual([]);
			await next(hook);
			expect(news()).toEqual([opens]);
			act(() => hook.result.current.closeMarket());
			expect(news()).toEqual([]);
			await next(hook);
			expect(news()).toEqual([due]);
		});

		test("the list of a search stops it, also on the day a series has just closed", async () => {
			const list = { kind: "search", id: "2026/0/cy" } as const;
			const { api, played } = scriptedCore({ market: { 0: [list] } });
			const hook = advance(api);
			expect(await next(hook)).toEqual(["market"]);
			expect(hook.result.current.market).toEqual([list]);
			expect(played()).toEqual([]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("what a command brings to the day is told without going on", async () => {
			const lastDay = { kind: "lastDay", id: "0" } as const;
			const today = { year: 2026, day: 0, stops: [lastDay], competitions: [] };
			const { api, played } = scriptedCore({ market: { 0: [lastDay] } });
			const hook = advance(api);
			act(() => hook.result.current.tellMarket(today));
			expect(hook.result.current.market).toEqual([lastDay]);
			act(() => hook.result.current.closeMarket());
			// Told: it neither comes again nor holds the next run.
			act(() => hook.result.current.tellMarket(today));
			expect(hook.result.current.market).toEqual([]);
			expect(played()).toEqual([]);
			expect(await next(hook)).toEqual(["end"]);
		});

		test("«Parar» halfway through a day does not take its last day as told", async () => {
			const lastDay = { kind: "lastDay", id: "1" } as const;
			// The core tells it once the day is over, not while it is played.
			const { api, played } = scriptedCore({
				market: { 1: [offer], 2: [offer, lastDay], 3: [offer] },
			});
			const hook = advance(api);
			await next(hook);
			expect(played()).toEqual([0, 0]);
			let stops: unknown;
			await act(async () => {
				const run = hook.result.current.start("stop");
				await new Promise((resolve) => setTimeout(resolve, 0));
				hook.result.current.stop();
				stops = await run;
			});
			expect(stops).toEqual([]);
			expect(played()).toEqual([0, 0, 1]);
			expect(await next(hook)).toEqual(["market"]);
			expect(played()).toEqual([0, 0, 1, 1]);
		});
	});

	test("a place at Worlds for the user's league stops it once the day is closed (plan 12, D1)", async () => {
		const { api, played } = scriptedCore({
			places: { day: 1, batch: 1, mine: true },
		});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["places"]);
		expect(played()).toEqual([0, 0, 1, 1]);
		// It has been told: the next one goes on.
		expect(await next(hook)).toEqual(["end"]);
	});

	test("the places of other leagues do not stop it (plan 12, D1)", async () => {
		const { api } = scriptedCore({ places: { day: 1, batch: 1, mine: false } });
		expect(await next(advance(api))).toEqual(["end"]);
	});

	test("without a club, an offer to answer stops it, also halfway through a day (W2)", async () => {
		const { api, played } = scriptedCore({ offer: { day: 1, batch: 1 } });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["offers"]);
		expect(played()).toEqual([0, 0, 1, 1]);
		expect(hook.result.current.error).toBeNull();
		expect(hook.result.current.busy).toBe(false);
	});

	test("the end of the career stops it for good (W3)", async () => {
		const { api, played } = scriptedCore({ ends: 0 });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["ended"]);
		expect(played()).toEqual([0]);
	});

	test("a draw stops it and opens its ceremony; closing it does not go on", async () => {
		const { api, played } = scriptedCore({
			draws: { "msi/bracket": { day: 1, batch: 1 } },
		});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["draw"]);
		expect(played()).toEqual([0, 0, 1, 1]);
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
		await closeDrawAndFlush(hook.result.current.closeDraw);
		expect(hook.result.current.draw).toBeNull();
		expect(played()).toEqual([0, 0, 1, 1]);
		expect(hook.result.current.busy).toBe(false);
	});

	test("«Un día» with a draw already known opens its ceremony and, closed, does not play the day", async () => {
		const { api, played } = scriptedCore({
			draws: { "msi/bracket": { day: 0, batch: 0 } },
		});
		const hook = advance(api);
		let stops: readonly string[] = [];
		await act(async () => {
			stops = await hook.result.current.start("step");
		});
		expect(stops).toEqual(["draw"]);
		expect(hook.result.current.draw).not.toBeNull();
		await closeDrawAndFlush(hook.result.current.closeDraw);
		expect(played()).toEqual([]);
		// The next «Un día» plays that day and stops.
		await act(async () => {
			stops = await hook.result.current.start("step");
		});
		expect(played()).toEqual([0, 0]);
		expect(stops).toEqual([]);
	});

	test("the user's series stops it and waits", async () => {
		const { api, played } = scriptedCore({ mine: 3 });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["series"]);
		expect(played()).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
		expect(hook.result.current.pending).toEqual({
			series: "s9",
			teams: ["forge", "gen"],
		});
	});

	test("several stops of one day come together: draw, then board, then the series", async () => {
		const { api, played } = scriptedCore({
			draws: { "msi/bracket": { day: 2, batch: 1 } },
			verdicts: [{ day: 2, batch: 1 }],
			mine: 2,
		});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["draw", "meeting", "series"]);
		expect(played()).toEqual([0, 0, 1, 1, 2, 2]);
		expect(hook.result.current.draw).not.toBeNull();
		expect(hook.result.current.pending).not.toBeNull();
	});

	test("without other stops it plays to the end of the season (A4)", async () => {
		const { api, played } = scriptedCore({});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["end"]);
		expect(Math.max(...played())).toBe(LAST_DAY);
		// Once over, there is nothing left to play.
		expect(await next(hook)).toEqual(["end"]);
		expect(Math.max(...played())).toBe(LAST_DAY);
	});

	test("reopened on the day of the user's series, it stops at it without playing", async () => {
		const { api } = scriptedCore({ waiting: true });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["series"]);
		expect(hook.result.current.error).toBeNull();
		expect(hook.result.current.pending).toEqual({
			series: "s9",
			teams: ["forge", "gen"],
		});
	});
});

test("A2: «Parar» stops it after the batch under way, with no stop reached", async () => {
	const { api, played } = scriptedCore({});
	const hook = advance(api);
	const sent = api.send.getMockImplementation();
	if (!sent) throw new Error("no send");
	api.send.mockImplementation(async (command) => {
		const result = await sent(command);
		if (api.send.mock.calls.length === 3) hook.result.current.stop();
		return result;
	});
	expect(await next(hook)).toEqual([]);
	expect(played()).toEqual([0, 0, 1]);
});

describe("A3: with «Simular», the coach plays the user's series and it goes on", () => {
	test("to the next stop", async () => {
		mySeries.set("simulate");
		const { api, played } = scriptedCore({
			mine: 1,
			verdicts: [{ day: 4, batch: 2 }],
		});
		const hook = advance(api);
		expect(await next(hook)).toEqual(["meeting"]);
		expect(played()).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
		expect(
			api.send.mock.calls.filter(
				([command]) => command.kind === "season.simulateSeries",
			),
		).toHaveLength(1);
		expect(hook.result.current.pending).toBeNull();
	});

	test("a series left waiting goes to the coach once the setting says so", async () => {
		const { api } = scriptedCore({ mine: 1 });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["series"]);
		mySeries.set("simulate");
		expect(await next(hook)).toEqual(["end"]);
		expect(hook.result.current.pending).toBeNull();
	});

	test("also when the career was reopened with the series waiting", async () => {
		mySeries.set("simulate");
		const { api } = scriptedCore({ waiting: true });
		const hook = advance(api);
		expect(await next(hook)).toEqual(["end"]);
		expect(hook.result.current.pending).toBeNull();
	});
});

test("Continuar saves and queries less for cheap series and backs off before Parar", async () => {
	const { api } = scriptedCore({});
	let work = 0;
	const hook = advance(api, () => work);
	let played = 0;
	const batches: number[] = [];
	api.send.mockImplementation(async ({ payload }) => {
		const { maxSeries } = payload as { maxSeries: number };
		batches.push(maxSeries);
		work += maxSeries * (batches.length === 1 ? 20 : 150);
		if (batches.length === 3) hook.result.current.stop();
		const facts = Array.from({ length: maxSeries }, () => ({
			type: "competition.seriesRecorded",
			position: ++played,
		}));
		return { ok: true as const, position: played, facts };
	});
	expect(await next(hook)).toEqual([]);
	expect(batches).toEqual([2, 4, 2]);
	expect(api.send.mock.calls.length).toBeLessThan(Math.ceil(played / 2));
	expect(api.query.mock.calls.length).toBeLessThan(1 + Math.ceil(played / 2));
});
