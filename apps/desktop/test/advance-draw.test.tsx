import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
	type AdvanceMode,
	useSeasonAdvance,
} from "../src/renderer/competition/advance";
import { CoreProvider } from "../src/renderer/core";
import type { CoreApi, CoreCommand } from "../src/shared/bridge";
import { closeDrawAndFlush } from "./close-draw";

// Plan 33, SV20 to SV22 (#715): the advance stops on the day a draw becomes
// known, hands its ceremony to the screen and, once closed, goes on alone.

afterEach(cleanup);

interface Script {
	/** Draws by `competition/stage` and the batch (`day`, 1-based `batch`) that makes them known. */
	readonly draws?: Readonly<Record<string, { day: number; batch: number }>>;
	/** The user's series comes up at this batch. */
	readonly pending?: { day: number; batch: number };
	/** The day a tiebreaker of its last day makes the play-in a day longer. */
	readonly tiedOn?: number;
}

const BATCHES = 2;
const LAST_DAY = 8;

/**
 * A season of one competition played in batches of two per day: a play-in
 * from day 0 to 3 and a bracket from day 4 to 8.
 */
function scriptedCore({ draws = {}, pending, tiedOn }: Script = {}) {
	let year = 2026;
	let day = 0;
	let batch = 0;
	let position = 0;
	const reached = (at: { day: number; batch: number }) =>
		day > at.day || (day === at.day && batch >= at.batch);
	const stage = (id: string, startDay: number, endDay: number) => ({
		stage: id,
		play: "singleElim",
		status: day > endDay ? "finished" : day >= startDay ? "live" : "pending",
		startDay,
		endDay,
	});
	const playInEnd = () => (tiedOn !== undefined && day <= tiedOn ? 2 : 3);
	const overview = () => ({
		year,
		day: day > LAST_DAY ? null : day,
		competitions: [
			{
				id: "msi",
				status: day > LAST_DAY ? "finished" : "live",
				stages: [
					stage("playIn", 0, playInEnd()),
					stage("bracket", 4, LAST_DAY),
				],
				draws: Object.entries(draws).map(([key, at]) => ({
					stage: key.split("/")[1],
					stages: [key.split("/")[1]],
					status: reached(at) ? "ready" : "waiting",
				})),
			},
		],
	});
	const api = {
		open: vi.fn(async () => ({ ok: true as const, sessionId: 1 })),
		send: vi.fn(async (command: CoreCommand) => {
			if (command.kind !== "season.playDay") throw new Error(command.kind);
			// A batch takes a moment, as in the core's process: the screen renders between batches.
			await new Promise((resolve) => setTimeout(resolve, 0));
			batch += 1;
			const facts =
				pending && pending.day === day && pending.batch === batch
					? [
							{
								type: "competition.seriesPending",
								position,
								series: "s1",
								teams: ["t1", "gen"],
							},
						]
					: [];
			// The day closes after its last batch, unless the user's series holds it.
			if (batch === BATCHES && !facts.length) {
				day += 1;
				batch = 0;
			}
			position += 1;
			return { ok: true as const, position, facts };
		}),
		end: async () => ({ ok: true as const }),
		query: vi.fn(async () => ({ ok: true as const, view: overview() })),
		subscribe: () => () => {},
	} satisfies CoreApi;
	const playedDays = () =>
		api.send.mock.calls.map(
			([command]) => (command.payload as { day: number }).day,
		);
	/** The career's next season (#1429): the same stages, from day 0. */
	const nextSeason = () => {
		year += 1;
		day = 0;
		batch = 0;
	};
	return { api, playedDays, nextSeason };
}

/** `client` is the renderer's session: what it has seen outlives the screen. */
function advance(
	api: CoreApi,
	client = new QueryClient(),
	season = { sessionId: 1, position: { current: 0 } },
) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>
			<CoreProvider api={api}>{children}</CoreProvider>
		</QueryClientProvider>
	);
	/** Every run the hook has shown, to read the one after a ceremony. */
	const runs: unknown[] = [];
	const hook = renderHook(
		() => {
			const shown = useSeasonAdvance(season);
			if (shown.run && runs.at(-1) !== shown.run) runs.push(shown.run);
			return shown;
		},
		{ wrapper },
	);
	return Object.assign(hook, { runs });
}

async function play(hook: ReturnType<typeof advance>, mode: AdvanceMode) {
	await act(async () => {
		await hook.result.current.start(mode);
	});
}

describe("SV20: the advance stops on the day a draw becomes known", () => {
	test.each(["day", "stage", "season"] as const)(
		"in «%s» it closes the day, then opens the ceremony",
		async (mode) => {
			const { api, playedDays } = scriptedCore({
				draws: { "msi/bracket": { day: 0, batch: 1 } },
			});
			const hook = advance(api);
			await play(hook, mode);
			// The first batch made the draw known; the second one closed the day.
			expect(playedDays()).toEqual([0, 0]);
			expect(hook.result.current.draw).toEqual({
				competition: "msi",
				stage: "bracket",
			});
			expect(hook.result.current.run).toBeNull();
		},
	);

	test("a draw known but never seen opens before the first day, then the run goes on", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 0, batch: 0 } },
		});
		const hook = advance(api);
		await play(hook, "stage");
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
		expect(playedDays()).toEqual([]);
		const before = hook.runs.length;
		act(() => hook.result.current.closeDraw());
		await waitFor(() => expect(hook.result.current.busy).toBe(false));
		expect(hook.runs[before]).toMatchObject({
			mode: "stage",
			fromDay: 0,
			day: 0,
			toDay: 4,
			target: { competition: "msi", stage: "playIn" },
		});
		expect(new Set(playedDays())).toEqual(new Set([0, 1, 2, 3]));
	});

	test("a draw already seen in this session does not open again", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 0, batch: 0 } },
		});
		const client = new QueryClient();
		const season = { sessionId: 1, position: { current: 0 } };
		const first = advance(api, client, season);
		await play(first, "day");
		act(() => first.result.current.closeDraw());
		await waitFor(() => expect(first.result.current.busy).toBe(false));
		expect(playedDays()).toEqual([0, 0]);
		// Leaving the screen and coming back keeps what was seen.
		first.unmount();
		const again = advance(api, client, season);
		await play(again, "day");
		expect(again.result.current.draw).toBeNull();
		expect(playedDays()).toEqual([0, 0, 1, 1]);
	});

	test("the same stage's draw of the career's next season opens again (#1429)", async () => {
		const { api, nextSeason } = scriptedCore({
			draws: { "msi/bracket": { day: 0, batch: 0 } },
		});
		const client = new QueryClient();
		const season = { sessionId: 1, position: { current: 0 } };
		const first = advance(api, client, season);
		await play(first, "day");
		act(() => first.result.current.closeDraw());
		await waitFor(() => expect(first.result.current.busy).toBe(false));
		first.unmount();
		nextSeason();
		const again = advance(api, client, season);
		await play(again, "day");
		expect(again.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
	});

	test("two draws on the same day open one ceremony after the other", async () => {
		const { api, playedDays } = scriptedCore({
			draws: {
				"msi/playIn": { day: 2, batch: 1 },
				"msi/bracket": { day: 2, batch: 2 },
			},
		});
		const hook = advance(api);
		await play(hook, "season");
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "playIn",
		});
		act(() => hook.result.current.closeDraw());
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
		// Nothing is played while a ceremony is still open.
		expect(Math.max(...playedDays())).toBe(2);
	});
});

test("the end of the run follows a stage that a tiebreaker makes longer (#2233)", async () => {
	const { api, playedDays } = scriptedCore({ tiedOn: 2 });
	const hook = advance(api);
	await play(hook, "stage");
	expect(new Set(playedDays())).toEqual(new Set([0, 1, 2, 3]));
	expect(hook.runs[0]).toMatchObject({ day: 0, toDay: 3 });
	expect(hook.runs).toContainEqual(
		expect.objectContaining({ day: 3, toDay: 4 }),
	);
});

describe("SV21: closing the ceremony goes on with the same mode and goal (D4)", () => {
	test("«Whole season» goes on to the end of the season", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 3, batch: 1 } },
		});
		const hook = advance(api);
		await play(hook, "season");
		expect(Math.max(...playedDays())).toBe(3);
		const before = hook.runs.length;
		act(() => hook.result.current.closeDraw());
		await waitFor(() => expect(hook.result.current.busy).toBe(false));
		// The bar goes on counting from the first day to the end of the season.
		expect(hook.runs[before]).toMatchObject({
			mode: "season",
			fromDay: 0,
			toDay: LAST_DAY + 1,
			day: 4,
		});
		expect(Math.max(...playedDays())).toBe(LAST_DAY);
		expect(hook.result.current.draw).toBeNull();
	});

	test("«Until end of stage» keeps its stage and stops at its end", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 1, batch: 2 } },
		});
		const hook = advance(api);
		await play(hook, "stage");
		const target = { competition: "msi", stage: "playIn" };
		expect(Math.max(...playedDays())).toBe(1);
		const before = hook.runs.length;
		act(() => hook.result.current.closeDraw());
		await waitFor(() => expect(hook.result.current.busy).toBe(false));
		expect(hook.runs[before]).toMatchObject({ mode: "stage", target, day: 2 });
		expect(Math.max(...playedDays())).toBe(3);
	});

	test("«Play day» does not go on: the day is over", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 0, batch: 2 } },
		});
		const hook = advance(api);
		await play(hook, "day");
		await closeDrawAndFlush(hook.result.current.closeDraw);
		expect(playedDays()).toEqual([0, 0]);
		expect(hook.result.current.run).toBeNull();
		expect(hook.result.current.busy).toBe(false);
	});

	test("after «Stop» the ceremony opens and the advance does not go on", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 1, batch: 1 } },
		});
		const hook = advance(api);
		const sent = api.send.getMockImplementation();
		if (!sent) throw new Error("no send");
		api.send.mockImplementation(async (command) => {
			const result = await sent(command);
			if (api.send.mock.calls.length === 3) hook.result.current.stop();
			return result;
		});
		await play(hook, "season");
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
		await closeDrawAndFlush(hook.result.current.closeDraw);
		expect(playedDays()).toEqual([0, 0, 1]);
		expect(hook.result.current.busy).toBe(false);
	});
});

describe("SV22: the ceremony comes before the user's series", () => {
	test("both are kept; after the ceremony the series waits and nothing is played", async () => {
		const { api, playedDays } = scriptedCore({
			draws: { "msi/bracket": { day: 2, batch: 1 } },
			pending: { day: 2, batch: 2 },
		});
		const hook = advance(api);
		await play(hook, "season");
		expect(hook.result.current.draw).toEqual({
			competition: "msi",
			stage: "bracket",
		});
		expect(hook.result.current.pending).toEqual({
			series: "s1",
			teams: ["t1", "gen"],
		});
		await closeDrawAndFlush(hook.result.current.closeDraw);
		expect(hook.result.current.draw).toBeNull();
		expect(hook.result.current.pending).not.toBeNull();
		expect(playedDays()).toEqual([0, 0, 1, 1, 2, 2]);
	});
});
