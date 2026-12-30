import type { DrawView } from "@rift-legends/contracts";
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	type CeremonyEnd,
	DrawCeremony,
} from "../src/renderer/competition/draw/draw-ceremony";
import { pacing } from "../src/renderer/draft/broadcast/pacing";
import { renderInLocale } from "./render-in-locale";

// Plan 33, SV11 to SV19 (#713, #714): the draw ceremony, ball by ball. The
// travel of each ball (SV12, SV16) is checked on the calls to `animate`.

/** Every call to `animate`, with the controls it returned. */
const motion = vi.hoisted(() => ({
	calls: [] as {
		element: Element;
		keyframes: Record<string, unknown>;
		options: { duration?: number; delay?: number };
		complete: () => void;
	}[],
}));
vi.mock("motion/mini", () => ({
	animate: vi.fn(
		(
			target: Element | Element[],
			keyframes: Record<string, unknown>,
			options: { duration?: number; delay?: number } = {},
		) => {
			const complete = vi.fn();
			for (const element of [target].flat())
				motion.calls.push({ element, keyframes, options, complete });
			return { complete, cancel: vi.fn(), stop: vi.fn() };
		},
	),
}));

beforeEach(() => {
	motion.calls.length = 0;
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

const teams: Record<string, { name: string; short?: string; league?: string }> =
	{
		a: { name: "Alpha Esports", short: "ALP", league: "LCK" },
		b: { name: "Bravo Gaming", short: "BRV" },
		c: { name: "Charlie", short: "CHA" },
		d: { name: "Delta Dynasty International", short: "DEL" },
		e: { name: "Echo", short: "ECH" },
		f: { name: "Foxtrot", short: "FOX" },
		g: { name: "Golf", short: "GLF" },
		h: { name: "Hotel", short: "HTL" },
	};
const team = (id: string) => teams[id] ?? { name: id };

const step = (
	team: string,
	origin: number,
	destination: string,
	slot: number,
	relaxed?: DrawView["relaxed"],
) => ({ team, origin, destination, slot, ...(relaxed && { relaxed }) });

/** Like First Stand: four pots of two into two groups of four. */
const groups = (relaxed = true): DrawView => ({
	stage: "groupA",
	stages: ["groupA", "groupB"],
	kind: "groups",
	rule: { avoidSameLeague: true },
	origins: [
		{ number: 1, teams: ["a", "b"] },
		{ number: 2, teams: ["c", "d"] },
		{ number: 3, teams: ["e", "f"] },
		{ number: 4, teams: ["g", "h"] },
	],
	destinations: [
		{ id: "groupA", size: 4 },
		{ id: "groupB", size: 4 },
	],
	steps: [
		step("a", 1, "groupA", 0),
		step("b", 1, "groupB", 0),
		step("c", 2, "groupA", 1),
		step("d", 2, "groupB", 1),
		step("e", 3, "groupA", 2),
		step("f", 3, "groupB", 2, relaxed ? ["league"] : undefined),
		step("g", 4, "groupA", 3),
		step("h", 4, "groupB", 3),
	],
	relaxed: relaxed ? ["league"] : [],
});

/** Like MSI: four tiers of two into four series, 1 against 4, 2 against 3. */
const pairs: DrawView = {
	stage: "bracket",
	stages: ["bracket"],
	kind: "pairs",
	rule: {
		meet: [
			[1, 4],
			[2, 3],
		],
		avoid: ["regionHalf"],
	},
	origins: [
		{ number: 1, teams: ["a", "b"] },
		{ number: 2, teams: ["c", "d"] },
		{ number: 3, teams: ["e", "f"] },
		{ number: 4, teams: ["g", "h"] },
	],
	destinations: ["u1-1", "u1-2", "u1-3", "u1-4"].map((id) => ({
		id,
		size: 2,
	})),
	steps: [
		step("a", 1, "u1-1", 0),
		step("h", 4, "u1-1", 1),
		step("b", 1, "u1-2", 0),
		step("g", 4, "u1-2", 1),
		step("c", 2, "u1-3", 0),
		step("f", 3, "u1-3", 1, ["regionHalf"]),
		step("d", 2, "u1-4", 0),
		step("e", 3, "u1-4", 1),
	],
	relaxed: ["regionHalf"],
};

const groupName: Record<string, Record<string, string>> = {
	"en-US": { groupA: "Group A", groupB: "Group B" },
	"es-ES": { groupA: "Grupo A", groupB: "Grupo B" },
};
const seriesName = (locale: string) => (id: string) =>
	locale === "es-ES"
		? `Cuartos de final, serie ${id.slice(-1)}`
		: `Quarterfinal, series ${id.slice(-1)}`;

async function open(
	draw: DrawView = groups(),
	{
		locale = "en-US",
		end = "continue" as CeremonyEnd,
		onClose = vi.fn(),
		pots = false,
		series = seriesName,
		stage = undefined as string | undefined,
	} = {},
) {
	const user = userEvent.setup();
	const destination =
		draw.kind === "groups"
			? (id: string) => groupName[locale]?.[id] ?? id
			: series(locale);
	const view = await renderInLocale(
		<DrawCeremony
			competition="first-stand"
			draw={draw}
			names={{ team, destination }}
			pots={pots}
			stage={stage}
			end={end}
			onClose={onClose}
		/>,
		locale,
	);
	return { user, onClose, view };
}

const dialog = () => screen.getByRole("dialog");
const button = (name: string) =>
	within(dialog()).queryByRole("button", { name });
const destination = (name: string) =>
	within(dialog()).getByRole("list", { name: new RegExp(`^${name}`) });
const slots = (name: string) =>
	within(destination(name))
		.getAllByRole("listitem")
		.map((item) => item.getAttribute("aria-label") ?? item.textContent);
const origin = (name: string) =>
	within(within(dialog()).getByRole("region", { name: /Pots|Tiers/ }))
		.getByRole("list", { name })
		.querySelectorAll("[data-team]");
const status = () => within(dialog()).getByRole("status").textContent;
const stage = () => dialog().querySelector("[data-stage]") as HTMLElement;
const pot = (name: string) =>
	within(dialog()).getByRole("list", { name }).closest("[data-origin]");

describe("SV11: on opening", () => {
	test.each([
		[
			"en-US",
			"Group draw, First Stand",
			"One team from each pot per group, never two from the same league",
			"Pot 1",
			"Group A",
			"To be drawn",
			"8 teams to draw",
		],
		[
			"es-ES",
			"Sorteo de los grupos, First Stand",
			"Un equipo de cada bombo por grupo, nunca dos de la misma liga",
			"Bombo 1",
			"Grupo A",
			"Por sortear",
			"8 equipos por sortear",
		],
	])(
		"%s: every team is in its pot and every slot is empty",
		async (locale, label, rule, pot, group, empty, ready) => {
			await open(groups(), { locale });
			const box = within(screen.getByRole("dialog", { name: label }));
			expect(box.getByText(rule)).toBeTruthy();
			const origins = box.getByRole("region", { name: /Pots|Bombos/ });
			const first = within(origins).getByRole("list", { name: pot });
			expect(
				[...first.querySelectorAll("[data-team]")].map((tile) =>
					tile.getAttribute("aria-label"),
				),
			).toEqual(["Alpha Esports", "Bravo Gaming"]);
			const list = box.getByRole("list", { name: group });
			expect(
				within(list)
					.getAllByRole("listitem")
					.map((item) => item.textContent),
			).toEqual([empty, empty, empty, empty]);
			expect(box.getByText(ready)).toBeTruthy();
		},
	);

	test("a tier with a shared Swiss record is named by it", async () => {
		const quarters: DrawView = {
			...pairs,
			rule: { meet: [[1, 3]], avoid: [] },
			origins: [
				{ number: 1, record: { wins: 3, losses: 0 }, teams: ["a", "b"] },
				{ number: 2, teams: ["c", "d", "e"] },
				{ number: 3, record: { wins: 3, losses: 2 }, teams: ["f", "g", "h"] },
			],
		};
		await open(quarters);
		const tiers = within(dialog()).getByRole("region", { name: "Tiers" });
		expect(within(tiers).getByRole("list", { name: "3 – 0" })).toBeTruthy();
		expect(within(tiers).getByRole("list", { name: "Tier 2" })).toBeTruthy();
		expect(
			within(dialog()).getByText("Tiered draw: 3 – 0 against 3 – 2"),
		).toBeTruthy();
	});

	test("the bracket rule names the tier matchups and what is avoided", async () => {
		await open(pairs);
		expect(
			within(dialog()).getByText(
				"Tiered draw: 1 against 4, 2 against 3. Teams from the same region in different halves of the bracket",
			),
		).toBeTruthy();
	});
});

describe("#825: the title names the stage", () => {
	test.each([
		["en-US", "Bracket draw: Swiss", "Bracket draw: Swiss, First Stand"],
		[
			"es-ES",
			"Sorteo del cuadro: Swiss",
			"Sorteo del cuadro: Swiss, First Stand",
		],
	])("%s: «%s»", async (locale, title, label) => {
		await open(pairs, { locale, stage: "Swiss" });
		const box = within(screen.getByRole("dialog", { name: label }));
		expect(box.getByRole("heading", { level: 2 }).textContent).toBe(title);
	});

	test("without a stage, the title is the kind of draw", async () => {
		await open(pairs);
		expect(
			within(dialog()).getByRole("heading", { level: 2 }).textContent,
		).toBe("Bracket draw");
	});
});

describe("SV12: «Next»", () => {
	test("places one team and marks the last one placed", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		expect(slots("Group A")).toEqual([
			"Alpha Esports",
			"To be drawn",
			"To be drawn",
			"To be drawn",
		]);
		expect(origin("Pot 1")).toHaveLength(1);
		expect(within(dialog()).getByText("Team 1 of 8")).toBeTruthy();
		await user.click(button("Next") as HTMLElement);
		await user.click(button("Next") as HTMLElement);
		expect(within(dialog()).getByText("Team 3 of 8")).toBeTruthy();
		const marked = dialog().querySelectorAll("[data-last]");
		expect([...marked].map((tile) => tile.getAttribute("aria-label"))).toEqual([
			"Charlie",
		]);
		expect(marked[0]?.className).toMatch(/\bborder-action\b/);
	});

	test("in a bracket, each team goes to its series", async () => {
		const { user } = await open(pairs);
		await user.click(button("Next") as HTMLElement);
		await user.click(button("Next") as HTMLElement);
		expect(
			within(dialog()).getByRole("list", {
				name: "Quarterfinal, series 1: Alpha Esports against Hotel",
			}),
		).toBeTruthy();
		expect(
			within(dialog()).getByRole("list", {
				name: "Quarterfinal, series 2: To be drawn against To be drawn",
			}),
		).toBeTruthy();
	});
});

describe("SV13: «Skip»", () => {
	test("places every team left and leaves the final result", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		await user.click(button("Skip") as HTMLElement);
		expect(slots("Group A")).toEqual([
			"Alpha Esports",
			"Charlie",
			"Echo",
			"Golf",
		]);
		expect(slots("Group B")).toEqual([
			"Bravo Gaming",
			"Delta Dynasty International",
			"Foxtrot",
			"Hotel",
		]);
		expect(within(dialog()).getByText("Draw complete")).toBeTruthy();
		expect(button("Skip")).toBeNull();
		expect(button("Next")).toBeNull();
		// Skipping places many teams at once: none is marked as the last one.
		expect(dialog().querySelector("[data-last]")).toBeNull();
	});

	test("is not offered for the last ball", async () => {
		const { user } = await open();
		for (let i = 0; i < 7; i++) await user.click(button("Next") as HTMLElement);
		expect(button("Skip")).toBeNull();
		expect(button("Next")).toBeTruthy();
	});
});

describe("SV14: a relaxed rule", () => {
	const reason =
		"Two teams from the same league in one group: no other place was possible";

	test("is told on the step that breaks it, with its group marked", async () => {
		const { user } = await open();
		for (let i = 0; i < 5; i++) await user.click(button("Next") as HTMLElement);
		expect(within(dialog()).queryByText(reason)).toBeNull();
		expect(dialog().querySelector("[data-warn]")).toBeNull();
		await user.click(button("Next") as HTMLElement);
		// In the footer, next to the step, and on the stage, which has the warning border.
		expect(within(dialog()).getAllByText(reason)).toHaveLength(2);
		expect(within(stage()).getByText(reason)).toBeTruthy();
		expect(stage().className).toMatch(/\bborder-warn\b/);
		const marked = dialog().querySelectorAll("[data-warn]");
		expect(marked).toHaveLength(1);
		expect(marked[0]?.contains(destination("Group B"))).toBe(true);
		expect(marked[0]?.className).toMatch(/\bborder-warn\b/);
		await user.click(button("Next") as HTMLElement);
		expect(within(dialog()).queryByText(reason)).toBeNull();
		expect(dialog().querySelector("[data-warn]")).toBeNull();
		expect(stage().className).not.toMatch(/\bborder-warn\b/);
	});

	test("stays in its group after «Skip»", async () => {
		const { user } = await open();
		await user.click(button("Skip") as HTMLElement);
		const marked = dialog().querySelectorAll("[data-warn]");
		expect(marked).toHaveLength(1);
		expect(within(marked[0] as HTMLElement).getByText(reason)).toBeTruthy();
		expect(marked[0]?.contains(destination("Group B"))).toBe(true);
	});

	test("a bracket names the series it breaks", async () => {
		const { user } = await open(pairs);
		for (let i = 0; i < 6; i++) await user.click(button("Next") as HTMLElement);
		expect(
			within(stage()).getByText(
				"Same region in one half of the bracket: no other draw was possible",
			),
		).toBeTruthy();
		const marked = dialog().querySelector("[data-warn]");
		expect(
			marked?.contains(
				within(dialog()).getByRole("list", {
					name: "Quarterfinal, series 3: Charlie against Foxtrot",
				}),
			),
		).toBe(true);
	});

	test("without relaxed rules, no reason and no warning border", async () => {
		const { user } = await open(groups(false));
		for (let i = 0; i < 8; i++) {
			expect(dialog().querySelector("[data-warn]")).toBeNull();
			const next = button("Next");
			if (next) await user.click(next);
		}
		expect(within(dialog()).queryByText(reason)).toBeNull();
		expect(dialog().querySelector("[data-warn]")).toBeNull();
	});

	test.each([
		["continue", "Continue"],
		["close", "Close"],
	] as const)("at the end, «%s» closes it", async (end, name) => {
		const { user, onClose } = await open(groups(), { end });
		await user.click(button("Skip") as HTMLElement);
		await user.click(button(name) as HTMLElement);
		expect(onClose).toHaveBeenCalledOnce();
	});
});

test("SV15: watching again starts from zero and gives the same steps", async () => {
	const first = await open();
	await first.user.click(button("Next") as HTMLElement);
	await first.user.click(button("Next") as HTMLElement);
	const seen = slots("Group B");
	first.view.unmount();
	const second = await open();
	expect(slots("Group A")).toEqual(Array(4).fill("To be drawn"));
	await second.user.click(button("Next") as HTMLElement);
	await second.user.click(button("Next") as HTMLElement);
	expect(slots("Group B")).toEqual(seen);
});

describe("SV17: keyboard", () => {
	test("focus starts on «Next»; Enter and Space advance; the end gets the focus", async () => {
		const { user } = await open();
		expect(document.activeElement).toBe(button("Next"));
		await user.keyboard("{Enter}");
		await user.keyboard(" ");
		expect(within(dialog()).getByText("Team 2 of 8")).toBeTruthy();
		for (let i = 0; i < 6; i++) await user.keyboard("{Enter}");
		expect(document.activeElement).toBe(button("Continue"));
	});

	test("Escape skips, and at the end it closes", async () => {
		const { user, onClose } = await open();
		await user.keyboard("{Escape}");
		expect(within(dialog()).getByText("Draw complete")).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(button("Continue"));
		await user.keyboard("{Escape}");
		expect(onClose).toHaveBeenCalledOnce();
	});

	test("from the advance, a click outside does not close it", async () => {
		const { user, onClose } = await open(groups(), { end: "continue" });
		await user.click(button("Skip") as HTMLElement);
		await user.click(dialog());
		expect(onClose).not.toHaveBeenCalled();
	});

	test("from the hub, a click outside closes it", async () => {
		const { user, onClose } = await open(groups(), { end: "close" });
		await user.click(dialog());
		expect(onClose).toHaveBeenCalledOnce();
	});
});

describe("SV18: screen reader", () => {
	test.each([
		["en-US", "Pot 1: Alpha Esports, to Group A"],
		["es-ES", "Bombo 1: Alpha Esports, al grupo A"],
	])("%s: a polite region tells each step", async (locale, said) => {
		const { user } = await open(groups(), { locale });
		const region = within(dialog()).getByRole("status");
		expect(region.getAttribute("aria-live")).toBe("polite");
		await user.click(
			within(dialog()).getByRole("button", { name: /^(Next|Siguiente)$/ }),
		);
		expect(status()).toBe(said);
	});

	test("the reason of a relaxed rule is told in the same step", async () => {
		const { user } = await open();
		for (let i = 0; i < 6; i++) await user.click(button("Next") as HTMLElement);
		expect(status()).toBe(
			"Pot 3: Foxtrot, to Group B. Two teams from the same league in one group: no other place was possible",
		);
	});

	test("a bracket step names the tier and the series", async () => {
		const { user } = await open(pairs);
		await user.click(button("Next") as HTMLElement);
		expect(status()).toBe("Tier 1: Alpha Esports, to Quarterfinal, series 1");
	});

	test("«Skip» tells the draw is complete and reads the result by group", async () => {
		const { user } = await open();
		await user.click(button("Skip") as HTMLElement);
		expect(status()).toBe(
			"Draw complete. Group A: Alpha Esports, Charlie, Echo, Golf. Group B: Bravo Gaming, Delta Dynasty International, Foxtrot, Hotel",
		);
	});

	test("long names stay whole in the label and the Caja tooltip", async () => {
		const { user } = await open();
		const tile = [...origin("Pot 2")].find(
			(item) =>
				item.getAttribute("aria-label") === "Delta Dynasty International",
		) as HTMLElement;
		expect(tile.dataset.tooltip).toBe("Delta Dynasty International");
		expect(within(tile).getByText("DEL")).toBeTruthy();
		for (let i = 0; i < 4; i++) await user.click(button("Next") as HTMLElement);
		const placed = within(destination("Group B"))
			.getAllByRole("listitem")
			.find(
				(item) =>
					item.getAttribute("aria-label") === "Delta Dynasty International",
			) as HTMLElement;
		expect(placed.dataset.tooltip).toBe("Delta Dynasty International");
	});
});

test("SV19: the dialog fits its content within the window and never scrolls", async () => {
	await open();
	expect(dialog().className).toMatch(/\boverflow-hidden\b/);
	expect(dialog().className).toMatch(/\bmax-h-\[min\(/);
	expect(
		dialog().querySelector(
			"[class*='overflow-y-auto'],[class*='overflow-auto']",
		),
	).toBeNull();
});

describe("the central stage (#742)", () => {
	test("before the first ball it says which pot is next, and that pot is highlighted", async () => {
		await open();
		expect(within(stage()).getByText("Pot 1")).toBeTruthy();
		expect(within(stage()).getByText("Next ball")).toBeTruthy();
		expect(stage().getAttribute("aria-hidden")).toBe("true");
		const active = dialog().querySelectorAll("[data-active]");
		expect(active).toHaveLength(1);
		expect(active[0]).toBe(pot("Pot 1"));
		expect(active[0]?.className).toMatch(/\bborder-action\b/);
		expect(active[0]?.className).toMatch(/\bbg-surface\b/);
	});

	test("shows the team just drawn in full, its league and where it goes", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		const shown = within(stage());
		expect(shown.getByText("Alpha Esports")).toBeTruthy();
		expect(shown.getByText("LCK")).toBeTruthy();
		expect(shown.getByText("To Group A")).toBeTruthy();
		expect(shown.getByText("Pot 1")).toBeTruthy();
		// The next ball still comes from pot 1.
		expect(dialog().querySelector("[data-active]")).toBe(pot("Pot 1"));
		await user.click(button("Next") as HTMLElement);
		expect(dialog().querySelector("[data-active]")).toBe(pot("Pot 2"));
	});

	test("es-ES: the destination reads as a sentence", async () => {
		const { user } = await open(groups(), { locale: "es-ES" });
		await user.click(
			within(dialog()).getByRole("button", { name: "Siguiente" }),
		);
		expect(within(stage()).getByText("Al grupo A")).toBeTruthy();
	});

	test("a pot keeps only the teams left and says when it is empty", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		await user.click(button("Next") as HTMLElement);
		expect(origin("Pot 1")).toHaveLength(0);
		expect(
			within(pot("Pot 1") as HTMLElement).getByRole("img", {
				name: "All drawn",
			}),
		).toBeTruthy();
		expect(
			(pot("Pot 1") as HTMLElement).querySelectorAll(
				"[aria-hidden='true'].border-dashed",
			),
		).toHaveLength(0);
	});

	test("after «Skip» the stage says the draw is complete and no pot is active", async () => {
		const { user } = await open();
		await user.click(button("Skip") as HTMLElement);
		expect(within(stage()).getByText("Draw complete")).toBeTruthy();
		expect(dialog().querySelector("[data-active]")).toBeNull();
	});

	test("a bracket goes to its series", async () => {
		const { user } = await open(pairs);
		expect(within(stage()).getByText("Tier 1")).toBeTruthy();
		await user.click(button("Next") as HTMLElement);
		expect(within(stage()).getByText("To Quarterfinal, series 1")).toBeTruthy();
	});
});

/**
 * Like the Worlds Swiss (#717): sixteen teams in four pots of four, round 1
 * series by series, pot 1 against 4 and then 2 against 3.
 */
const swiss: DrawView = (() => {
	const ids = "abcdefghijklmnop".split("");
	const pot = (n: number) => ids.slice((n - 1) * 4, n * 4);
	const series = (n: number) => `swiss-1-${n}`;
	const steps = [
		...[0, 1, 2, 3].flatMap((i) => [
			step(pot(1)[i] as string, 1, series(i + 1), 0),
			step(pot(4)[i] as string, 4, series(i + 1), 1),
		]),
		...[0, 1, 2, 3].flatMap((i) => [
			step(pot(2)[i] as string, 2, series(i + 5), 0),
			step(pot(3)[i] as string, 3, series(i + 5), 1),
		]),
	];
	return {
		stage: "swiss",
		stages: ["swiss"],
		kind: "pairs",
		rule: {
			meet: [
				[1, 4],
				[2, 3],
			],
			avoid: ["region"],
		},
		origins: [1, 2, 3, 4].map((number) => ({ number, teams: pot(number) })),
		destinations: Array.from({ length: 8 }, (_, i) => ({
			id: series(i + 1),
			size: 2,
		})),
		steps,
		relaxed: [],
	};
})();
const roundOne = (locale: string) => (id: string) =>
	locale === "es-ES"
		? `Ronda 1, serie ${id.slice(-1)}`
		: `Round 1, series ${id.slice(-1)}`;

describe("#717: the Worlds Swiss round 1 is drawn from pots", () => {
	test.each([
		[
			"en-US",
			"Pots",
			"Pot",
			"Pot draw: 1 against 4, 2 against 3. No same-region pairings",
			"Pot 1: Alpha Esports, to Round 1, series 1",
		],
		[
			"es-ES",
			"Bombos",
			"Bombo",
			"Sorteo por bombos: 1 contra 4, 2 contra 3. Sin cruces de la misma región",
			"Bombo 1: Alpha Esports, a ronda 1, serie 1",
		],
	])(
		"%s: its origins are pots, never tiers",
		async (locale, origins, pot, rule, said) => {
			const { user } = await open(swiss, {
				locale,
				pots: true,
				series: roundOne,
			});
			const box = within(dialog());
			const region = box.getByRole("region", { name: origins });
			for (const n of [1, 2, 3, 4])
				expect(
					within(region)
						.getByRole("list", { name: `${pot} ${n}` })
						.querySelectorAll("[data-team]"),
				).toHaveLength(4);
			expect(box.queryByText(/Tier|Nivel/)).toBeNull();
			expect(box.getByText(rule)).toBeTruthy();
			expect(
				box.getByText(`${pot} 1`, { selector: "[data-stage] p" }),
			).toBeTruthy();
			await user.click(box.getByRole("button", { name: /^(Next|Siguiente)$/ }));
			expect(status()).toBe(said);
		},
	);

	test("«Skip» fills its eight series", async () => {
		const { user } = await open(swiss, { pots: true, series: roundOne });
		await user.click(button("Skip") as HTMLElement);
		expect(
			within(dialog()).getAllByRole("list", {
				name: /^Round 1, series [1-8]: .+ against .+$/,
			}),
		).toHaveLength(8);
		expect(within(dialog()).queryByText("To be drawn")).toBeNull();
		expect(within(dialog()).getByText("Team 16 of 16")).toBeTruthy();
	});
});

test("an emptied pot keeps the rows of its full size, so the dialog does not move", async () => {
	const { user } = await open();
	const rows = () =>
		(within(dialog()).getByRole("list", { name: "Pot 1" }) as HTMLElement).style
			.gridTemplateRows;
	const before = rows();
	expect(before).toMatch(/^repeat\(1, /);
	await user.click(button("Next") as HTMLElement);
	await user.click(button("Next") as HTMLElement);
	expect(rows()).toBe(before);
});

const tile = (group: string, name: string) =>
	within(destination(group)).getByRole("listitem", { name });
const callsOn = (element: Element) =>
	motion.calls.filter((call) => call.element === element);

/** A preference for reduced motion that the test can change. */
function reducedMotion(matches: boolean) {
	const listeners = new Set<() => void>();
	const query = {
		get matches() {
			return matches;
		},
		media: "(prefers-reduced-motion: reduce)",
		addEventListener: (_: string, listener: () => void) =>
			listeners.add(listener),
		removeEventListener: (_: string, listener: () => void) =>
			listeners.delete(listener),
	};
	vi.spyOn(window, "matchMedia").mockReturnValue(
		query as unknown as MediaQueryList,
	);
	return (next: boolean) => {
		matches = next;
		for (const listener of listeners) listener();
	};
}

describe("SV12: each ball travels (#714)", () => {
	test("the team rises from its pot to the stage and then travels to its slot", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		const crest = stage().querySelector("[data-stage-crest]");
		expect(crest).toBeTruthy();
		const [rise] = callsOn(crest as Element);
		expect(rise?.options.duration).toBe(pacing.drawRevealMs / 1000);
		const [travel] = callsOn(tile("Group A", "Alpha Esports"));
		expect(travel?.options.duration).toBe(pacing.drawBallMs / 1000);
		expect(travel?.options.delay).toBe(pacing.drawRevealMs / 1000);
		for (const { keyframes } of motion.calls)
			expect(
				Object.keys(keyframes).every((key) =>
					["transform", "opacity"].includes(key),
				),
			).toBe(true);
		// Only the ball just drawn moves.
		expect(callsOn(tile("Group A", "Alpha Esports"))).toHaveLength(1);
	});

	test("in a bracket the ball travels to its series", async () => {
		const { user } = await open(pairs);
		await user.click(button("Next") as HTMLElement);
		const series = within(dialog()).getByRole("list", {
			name: /^Quarterfinal, series 1/,
		});
		const placed = within(series).getByRole("listitem", {
			name: "Alpha Esports",
		});
		expect(callsOn(placed)).toHaveLength(1);
	});

	test("«Next» during the travel finishes it at once and starts the next ball", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		const first = [...motion.calls];
		expect(first.length).toBeGreaterThan(0);
		await user.click(button("Next") as HTMLElement);
		for (const call of first) expect(call.complete).toHaveBeenCalled();
		expect(callsOn(tile("Group B", "Bravo Gaming"))).toHaveLength(1);
		expect(callsOn(tile("Group A", "Alpha Esports"))).toHaveLength(1);
		expect(within(dialog()).getByText("Team 2 of 8")).toBeTruthy();
	});

	test("«Skip» during the travel finishes it and moves nothing else", async () => {
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		const first = [...motion.calls];
		expect(first.length).toBeGreaterThan(0);
		await user.click(button("Skip") as HTMLElement);
		for (const call of first) expect(call.complete).toHaveBeenCalled();
		expect(motion.calls).toHaveLength(first.length);
		expect(slots("Group B")).toEqual([
			"Bravo Gaming",
			"Delta Dynasty International",
			"Foxtrot",
			"Hotel",
		]);
	});

	test("closing the ceremony finishes the travel", async () => {
		const { user, view } = await open();
		await user.click(button("Next") as HTMLElement);
		const first = [...motion.calls];
		expect(first.length).toBeGreaterThan(0);
		view.unmount();
		for (const call of first) expect(call.complete).toHaveBeenCalled();
	});
});

describe("SV16: reduced motion (#714)", () => {
	test("nothing calls animate and each step places the team where it goes", async () => {
		reducedMotion(true);
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		await user.click(button("Next") as HTMLElement);
		expect(motion.calls).toHaveLength(0);
		expect(slots("Group A")[0]).toBe("Alpha Esports");
		expect(slots("Group B")[0]).toBe("Bravo Gaming");
	});

	test("changing the preference with the ceremony open finishes the travel and stops the next ones", async () => {
		const change = reducedMotion(false);
		const { user } = await open();
		await user.click(button("Next") as HTMLElement);
		const first = [...motion.calls];
		expect(first.length).toBeGreaterThan(0);
		act(() => change(true));
		for (const call of first) expect(call.complete).toHaveBeenCalled();
		await user.click(button("Next") as HTMLElement);
		expect(motion.calls).toHaveLength(first.length);
		act(() => change(false));
		expect(motion.calls).toHaveLength(first.length);
		await user.click(button("Next") as HTMLElement);
		expect(callsOn(tile("Group A", "Charlie"))).toHaveLength(1);
	});
});
