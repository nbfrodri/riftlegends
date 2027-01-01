import {
	type DraftEffect,
	type MatchEvent,
	type OddsView,
	ROLES,
	type SeriesOptions,
	type WinChance,
} from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import es from "../../../packages/i18n/locales/es.json" with { type: "json" };
import type { GameResult } from "../src/renderer/draft/result-data";
import { GameReport } from "../src/renderer/draft/result-game";
import { ResultWhy } from "../src/renderer/draft/result-why";
import type { CoreApi } from "../src/shared/bridge";
import { oddsRange } from "./draft-core";
import { renderWithCore } from "./season-core";

// #2258 and #1784: why a game was won or lost, and what the draft gave.

const options = {
	champions: [],
	teams: ["forge", "shoal"].map((id) => ({
		id,
		name: id === "forge" ? "Forge" : "Shoal",
		players: ROLES.map((role) => ({
			id: `${id}-${role}`,
			handle: `${id === "forge" ? "Forge" : "Shoal"}${role}`,
		})),
	})),
} as unknown as SeriesOptions;
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useSeriesOptions: () => options,
}));

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const dispute = (
	kind: MatchEvent["kind"],
	minute: number,
	causes: Record<string, number>,
) => ({
	type: "match.event" as const,
	game: 1,
	minute,
	second: 5,
	kind,
	side: "blue" as const,
	zone: "baron-pit" as const,
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 4000,
	causes: Object.entries(causes).map(([key, points]) => ({ key, points })),
});

/** A game Forge won as blue. */
const game = (more: Partial<GameResult> = {}) =>
	({
		game: 1,
		blue: "forge",
		red: "shoal",
		winner: "forge",
		duration: 1800,
		lines: [],
		kills: { blue: 10, red: 5 },
		disputes: [
			// The core does not sort the causes.
			dispute("baron", 28, { vision: -10, objectiveControl: 40, gold: 90 }),
			dispute("fight", 31, { teamfight: 20, chemistry: 50, gold: 80 }),
			dispute("tower", 20, { gold: 70 }),
		],
		...more,
	}) as GameResult;

type Answer = OddsView | "wrong-action";

async function show({
	result = game(),
	mine = "forge",
	answer = "wrong-action",
	locale = "es-ES",
}: {
	result?: GameResult;
	mine?: string | null;
	answer?: Answer;
	locale?: string;
} = {}) {
	const query = vi.fn(async () =>
		answer === "wrong-action"
			? { ok: false as const, error: { code: answer, params: {} } }
			: { ok: true as const, view: answer },
	);
	const core = { query, subscribe: () => () => {} } as unknown as CoreApi;
	await renderWithCore(
		<ResultWhy game={result} mine={mine} sessionId={1} />,
		core,
		locale,
	);
	return { query };
}

const reasons = () => within(screen.getByRole("list")).getAllByRole("listitem");

describe("the heading says whose reasons they are", () => {
	test.each([
		["es-ES", "forge", "Por qué habéis ganado"],
		["es-ES", "shoal", "Por qué ha ganado Forge"],
		["es-ES", null, "Por qué ha ganado Forge"],
		["en-US", "forge", "Why you won"],
		["en-US", "shoal", "Why Forge won"],
		["en-US", null, "Why Forge won"],
	])("%s, playing as %s: %s", async (locale, mine, heading) => {
		await show({ locale, mine });
		expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
		expect(screen.getByRole("list", { name: heading })).toBeTruthy();
	});
});

describe("the decisive disputes", () => {
	test("each says when, what and, in a few words, the reason that weighed most, in the order they were played", async () => {
		await show();
		expect(reasons().map((item) => item.textContent)).toEqual([
			// Nothing else explains it: the gold of the baron, more decisive, again.
			expect.stringMatching(/19:05.*Torre.*Ventaja de oro/),
			expect.stringMatching(/27:05.*Barón.*Ventaja de oro/),
			expect.stringMatching(/30:05.*Pelea.*Mejor química/),
		]);
	});

	test("the rest of what helped is in the tooltip and in the description, by keyboard", async () => {
		await show();
		const tile = within(reasons()[1] as HTMLElement).getByRole("group", {
			name: "Barón para Forge",
		});
		expect(tile.getAttribute("aria-description")).toContain(
			"control de objetivos",
		);
		// What held the winner back is not why it won.
		expect(tile.getAttribute("aria-description")).not.toContain("visión");
		// The whole reason, which the panel shortens.
		expect(tile.getAttribute("aria-description")).toContain(
			"La ventaja de oro",
		);
		await userEvent.tab();
		await userEvent.tab();
		expect(document.activeElement).toBe(tile);
		expect((await screen.findByRole("tooltip")).textContent).toContain(
			"control de objetivos",
		);
	});

	test("the tooltip names the reason that weighed most, though another play said it first", async () => {
		await show();
		const fight = reasons()[2] as HTMLElement;
		expect(fight.textContent).toContain("Mejor química");
		expect(
			within(fight).getByRole("group").getAttribute("aria-description"),
		).toContain(`ayudó: ${es["draft.result.cause.gold"]}`);
	});

	test("the tooltip stops at the next three reasons", async () => {
		const causes = { tempo: 20, macro: 30, form: 40, vision: 50, gold: 90 };
		await show({ result: game({ disputes: [dispute("baron", 28, causes)] }) });
		const text = within(reasons()[0] as HTMLElement)
			.getByRole("group")
			.getAttribute("aria-description");
		const told = (["vision", "form", "macro"] as const).map(
			(key) => es[`draft.result.cause.${key}`],
		);
		expect(text).toContain(`${told[0]}, ${told[1]} y ${told[2]}`);
		expect(text).not.toContain(es["draft.result.cause.tempo"]);
	});

	test("an objective nobody disputed says so", async () => {
		const disputes = [dispute("baron", 28, {})];
		await show({ result: game({ disputes }) });
		const [item] = reasons();
		expect(item?.textContent).toMatch(/27:05.*Barón.*Sin disputa/);
		const tile = within(item as HTMLElement).getByRole("group");
		expect(tile.getAttribute("aria-description")).toBe(
			"Barón para Forge. Sin disputa.",
		);
	});

	test("a play won with everything against it gives no reason, so it is left out", async () => {
		const disputes = [
			dispute("baron", 28, { gold: 90 }),
			dispute("fight", 31, { gold: -80, vision: 0 }),
		];
		await show({ result: game({ disputes }) });
		expect(reasons()).toHaveLength(1);
		expect(document.querySelectorAll("[data-lead]")).toHaveLength(1);
	});

	test("a game with none shows no reasons", async () => {
		const core = { query: vi.fn(), subscribe: () => () => {} };
		await renderWithCore(
			<GameReport
				game={game({ disputes: [] })}
				summary={undefined}
				showWinner
				mine="forge"
			/>,
			core as unknown as CoreApi,
			"es-ES",
		);
		expect(screen.queryByText(/Por qué/)).toBeNull();
	});
});

test("each dispute is marked at its second, on the curve of the gold", async () => {
	// Blue leads by 4,000 at the 20th minute, the top of the chart, and by half
	// of it at the 10th.
	const snapshots = [0, 10, 20].flatMap((minute, i) =>
		Array.from({ length: i === 2 ? 1 : 10 }, (_, n) => ({
			blue: { gold: 200 * (minute + n) },
			red: { gold: 0 },
		})),
	) as unknown as NonNullable<GameResult["snapshots"]>;
	const disputes = [
		{ ...dispute("baron", 16, { gold: 9 }), second: 0 },
		{ ...dispute("fight", 11, { gold: 8 }), second: 0 },
	];
	await show({ result: game({ snapshots, duration: 1200, disputes }) });
	const marks = document.querySelectorAll<HTMLElement>("[data-mark]");
	expect([...marks].map(({ style }) => [style.left, style.top])).toEqual([
		["50%", "25%"],
		["75%", "12.5%"],
	]);
});

/** The report of two maps, as its tabs show them. */
function Maps() {
	const [map, setMap] = useState(1);
	const snapshots = Array.from({ length: 30 }, () => ({
		blue: { gold: 200 },
		red: { gold: 0 },
	})) as unknown as NonNullable<GameResult["snapshots"]>;
	const disputes = [dispute("baron", 20 + map, { gold: 9 })];
	return (
		<>
			<button type="button" onClick={() => setMap(2)}>
				Mapa 2
			</button>
			<ResultWhy game={game({ game: map, snapshots, disputes })} />
		</>
	);
}

test("the lines start at the plays of the map on screen", async () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			disconnect() {}
		},
	);
	/** The middle of each play's icon, in a list 100 px wide. */
	let middles: number[] = [];
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
		function (this: Element) {
			const leads = [...document.querySelectorAll("[data-lead]")];
			const middle = middles[leads.indexOf(this)];
			return middle === undefined
				? new DOMRect(0, 0, 100, 10)
				: new DOMRect(middle - 2, 0, 4, 4);
		},
	);
	const starts = () =>
		[...document.querySelectorAll('svg[viewBox="0 0 100 10"] path')].map(
			(line) => Number(/^M([\d.]+)/.exec(line.getAttribute("d") ?? "")?.[1]),
		);
	const core = { query: vi.fn(), subscribe: () => () => {} };
	middles = [10];
	await renderWithCore(<Maps />, core as unknown as CoreApi, "es-ES");
	expect(starts()).toEqual([10]);
	middles = [40];
	await userEvent.click(screen.getByRole("button", { name: "Mapa 2" }));
	expect(starts()).toEqual([40]);
});

describe("the chemistry names its pair", () => {
	const pair = (side: "blue" | "red", favored: "blue" | "red" = "blue") => {
		const team = side === "blue" ? "forge" : "shoal";
		return game({
			chemistry: {
				favored,
				side,
				pair: [`${team}-bot`, `${team}-support`],
			} as NonNullable<GameResult["chemistry"]>,
		});
	};

	test.each([
		["es-ES", "blue", "Química Forgebot–Forgesupport"],
		["es-ES", "red", "Poca química Shoalbot–Shoalsupport"],
		["en-US", "blue", "Chemistry Forgebot–Forgesupport"],
		["en-US", "red", "Poor chemistry Shoalbot–Shoalsupport"],
	] as const)("%s, a pair of %s", async (locale, side, text) => {
		await show({ locale, result: pair(side) });
		const item = reasons()[2] as HTMLElement;
		expect(item.textContent).toContain(text);
		expect(item.querySelectorAll("[data-portrait]")).toHaveLength(2);
	});

	test("a pair that favours the other side is not named", async () => {
		await show({ result: pair("red", "red") });
		expect(reasons()[2]?.textContent).toContain("Mejor química");
	});
});

describe("your draft", () => {
	const chances = (after: WinChance, moved: DraftEffect) => ({
		before: oddsRange(45, 60),
		after,
		moved,
	});
	const better = chances(oddsRange(55, 70), "up");
	const worse = chances(oddsRange(35, 50), "down");

	test.each([
		["won", "es-ES", "forge", better, "Tu draft te dio ventaja", "good"],
		["lost", "es-ES", "shoal", better, "Tu draft te dio ventaja", "good"],
		["won", "es-ES", "forge", worse, "Tu draft te costó ventaja", "bad"],
		["lost", "en-US", "shoal", better, "Your draft gave you an edge", "good"],
		["won", "en-US", "forge", worse, "Your draft cost you an edge", "bad"],
	] as const)(
		"%s, %s, as %s: from the chances, never from the result",
		async (_, locale, mine, answer, text, tone) => {
			const { query } = await show({ locale, mine, answer });
			const line = await screen.findByText(text);
			expect(line.closest(`.text-${tone}`)).toBeTruthy();
			expect(query).toHaveBeenCalledWith(
				expect.objectContaining({
					kind: "odds.view",
					params: { screen: "result", game: 1 },
				}),
			);
			const described = line.closest("[aria-description]");
			expect(described?.getAttribute("aria-description")).toMatch(
				/45–60.*(55–70|35–50)/,
			);
		},
	);

	test.each([
		["barely moved", chances(oddsRange(55, 70), "same")],
		["is still being estimated", { before: oddsRange(45, 60), after: null }],
		["is not known", "wrong-action" as const],
	])("says nothing when its chance %s", async (_, answer) => {
		const { query } = await show({ answer });
		await waitFor(() => expect(query).toHaveBeenCalled());
		expect(reasons()).toHaveLength(3);
		expect(screen.queryByText(/Tu draft/)).toBeNull();
	});

	test("a game without the user's team never asks", async () => {
		const { query } = await show({ mine: null, answer: better });
		expect(query).not.toHaveBeenCalled();
		expect(screen.queryByText(/Tu draft/)).toBeNull();
	});
});
