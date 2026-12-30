import { packagedDraftContent } from "@rift-legends/core";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import {
	nextDraftStep,
	renderWithDraftCore,
	seedNextSeries,
} from "./draft-core";

/** Whether the ultimate icons are cached (#1183); off by default. */
const cache = vi.hoisted(() => ({ icons: false }));
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	useAssetSrc: (source: string, path: string) =>
		path.startsWith("ults/") && cache.icons
			? `rift-asset://${source}/${path}`
			: undefined,
}));

afterEach(() => {
	cleanup();
	cache.icons = false;
});
const queryCard = () => screen.queryByRole("region", { name: /Champion card/ });
const fixture: typeof packagedDraftContent = {
	...packagedDraftContent,
	matchups: [
		{
			champion: "rimefoil",
			against: "cragbell",
			role: "top",
			value: -9,
			reasons: ["range"],
		},
	],
	counters: [
		{
			champion: "rimefoil",
			against: "waxblade",
			value: 8,
			reasons: ["peelVsDive"],
		},
	],
	synergies: [
		{ a: "duskroot", b: "rimefoil", value: 6, reasons: ["chainCc"] },
		{ a: "rimefoil", b: "waxblade", value: 5 },
	],
};

/** The events of `user.hover`, fired synchronously so they run on fake timers. */
function hover(element: Element) {
	fireEvent.pointerOver(element);
	fireEvent.pointerEnter(element);
	fireEvent.mouseOver(element);
	fireEvent.mouseEnter(element);
	fireEvent.pointerMove(element);
	fireEvent.mouseMove(element);
}

/** Runs the interaction, then lets the 400 ms tooltip delay pass on fake timers. */
async function afterTooltipDelay(interact: () => void) {
	vi.useFakeTimers();
	try {
		interact();
		await act(() => vi.advanceTimersByTimeAsync(400));
	} finally {
		vi.useRealTimers();
	}
}

const LABELS = {
	"en-US": {
		setup: "Set up series",
		start: "Start series",
		champions: "Champions",
	},
	"es-ES": {
		setup: "Configurar serie",
		start: "Empezar serie",
		champions: "Campeones",
	},
} as const;

async function board(locale: keyof typeof LABELS = "en-US") {
	const labels = LABELS[locale];
	const user = userEvent.setup();
	const core = await renderWithDraftCore(
		<DraftScreen />,
		locale,
		undefined,
		fixture,
		{
			advanceAfter: (kind) =>
				kind === "series.start"
					? (view) => (view.phase === "side" ? nextDraftStep(view) : null)
					: undefined,
		},
	);
	await screen.findByRole("heading", { name: labels.setup });
	seedNextSeries();
	fireEvent.click(screen.getByRole("button", { name: labels.start }));
	const grid = within(
		await screen.findByRole("group", { name: labels.champions }),
	);
	return {
		user,
		core,
		grid,
		tile: grid.getByRole("button", { name: "Rimefoil" }),
		next: grid.getByRole("button", { name: "Cragbell" }),
	};
}

it("hovering a pool tile shows the right-click icon but no card; right click opens it and Escape closes it", async () => {
	const { user, core, tile, next } = await board();
	await afterTooltipDelay(() => hover(tile));
	expect(queryCard()).toBeNull();
	expect(
		core.api.query.mock.calls.some(([q]) => q.kind === "draft.champion"),
	).toBe(false);
	const icon = tile.querySelector('[data-slot="card-hint"]');
	expect(icon?.tagName.toLowerCase()).toBe("svg");
	expect(icon?.getAttribute("class")).toMatch(/group-hover:block/);
	expect(icon?.getAttribute("class")).toMatch(/group-focus-visible:block/);

	fireEvent.contextMenu(tile);
	const card = within(
		await screen.findByRole("region", { name: "Champion card: Rimefoil" }),
	);
	expect(await card.findByText("Magic")).toBeTruthy();
	for (const text of [
		"Mid",
		"Top",
		"Tier B",
		"Tier A",
		"Early game",
		"Poke",
		"Crowd control",
		"Mobility",
		"Frontline",
	])
		expect(card.getAllByText(text).length).toBeGreaterThan(0);
	const section = (name: string) => within(card.getByRole("region", { name }));
	expect(section("Wins against").getByText("Waxblade")).toBeTruthy();
	expect(section("Wins against").getByText("Team counter")).toBeTruthy();
	expect(section("Loses to").getByText("Cragbell")).toBeTruthy();
	expect(
		section("Loses to").getByText("Cragbell can trade from farther away."),
	).toBeTruthy();
	expect(
		section("Loses to").getByText("Overwhelming disadvantage"),
	).toBeTruthy();
	expect(section("Synergies").getByText("Duskroot")).toBeTruthy();
	expect(
		section("In this game").getByText("No related picks yet."),
	).toBeTruthy();
	await user.unhover(tile);
	await user.hover(next);
	expect(queryCard()?.getAttribute("aria-label")).toBe(
		"Champion card: Rimefoil",
	);
	expect(tile.getAttribute("aria-pressed")).toBe("false");
	await user.keyboard("{Escape}");
	expect(queryCard()).toBeNull();
});

// #1831: the range decides who dies in a fight, so the card shows it.
it.each([
	["es-ES", "Alcance", "Melee", "A distancia"],
	["en-US", "Range", "Melee", "Ranged"],
] as const)(
	"in %s the card says whether a support is melee or ranged",
	async (locale, term, melee, ranged) => {
		const { user, grid } = await board(locale);
		const range = async () =>
			(await screen.findByText(term)).nextElementSibling?.textContent;
		fireEvent.contextMenu(grid.getByRole("button", { name: "Bronzehook" }));
		expect(await range()).toBe(melee);
		await user.keyboard("{Escape}");
		fireEvent.contextMenu(grid.getByRole("button", { name: "Shellward" }));
		expect(await range()).toBe(ranged);
	},
);

it("focus alone opens no card; the key I opens it and Escape closes it and returns focus", async () => {
	const { user, tile, next } = await board();
	await afterTooltipDelay(() => {
		tile.focus();
		fireEvent.focus(tile);
	});
	expect(queryCard()).toBeNull();
	await user.keyboard("i");
	expect(
		await screen.findByRole("button", { name: "Close champion card" }),
	).toBeTruthy();
	fireEvent.focus(next);
	expect(queryCard()?.getAttribute("aria-label")).toBe(
		"Champion card: Rimefoil",
	);
	await user.keyboard("{Escape}");
	expect(queryCard()).toBeNull();
	expect(document.activeElement).toBe(tile);
});

it("a ban in the team column opens its card by right click, not on hover", async () => {
	const { core } = await board();
	await act(async () => {
		core.act("draft.ban", { team: "forge", champion: "waxblade" });
	});
	const ban = await screen.findByRole("button", { name: "Waxblade" });
	await afterTooltipDelay(() => hover(ban));
	expect(queryCard()).toBeNull();
	fireEvent.contextMenu(ban);
	expect(
		await screen.findByRole("region", { name: "Champion card: Waxblade" }),
	).toBeTruthy();
});

it("the right click hint is the only shortcut help, from the first visit (#680)", async () => {
	localStorage.clear();
	await board();
	expect(screen.queryByText(/Right click a champion or press I/)).toBeNull();
	expect(screen.queryByText("Right click: card")).toBeNull();
});

it("updates a pinned card as allies and enemies lock in their picks", async () => {
	const { core, tile } = await board();
	fireEvent.contextMenu(tile);
	await act(async () => {
		for (let pair = 0; pair < 3; pair++) {
			core.act("draft.ban", { team: "forge", champion: null });
			core.act("draft.ban", { team: "shoal", champion: null });
		}
		core.act("draft.pick", { team: "forge", champion: "duskroot" });
		core.act("draft.pick", { team: "shoal", champion: "cragbell" });
		core.act("draft.pick", { team: "shoal", champion: "waxblade" });
	});
	const game = within(
		await screen.findByRole("region", { name: "In this game" }),
	);
	for (const name of ["Duskroot", "Waxblade", "Cragbell"])
		expect(await game.findByText(name)).toBeTruthy();
	expect(game.getByText("Cragbell can trade from farther away.")).toBeTruthy();
	expect(game.getByText("They can chain their crowd control.")).toBeTruthy();
});

it("keeps the pinned card while the user selects and confirms another champion", async () => {
	const { core, user, tile, next } = await board();
	fireEvent.contextMenu(tile);
	await user.click(next);
	await user.click(screen.getByRole("button", { name: "Confirm ban" }));
	expect(core.sent.at(-1)).toMatchObject({
		kind: "draft.ban",
		payload: { champion: "cragbell" },
	});
	expect(queryCard()?.getAttribute("aria-label")).toBe(
		"Champion card: Rimefoil",
	);
});

it("can click through a draft turn without loading an incidental card on pointer focus", async () => {
	const { core, user, tile } = await board();
	await user.click(tile);
	await user.click(screen.getByRole("button", { name: "Confirm ban" }));
	expect(core.sent.at(-1)?.kind).toBe("draft.ban");
	expect(
		core.api.query.mock.calls.some(([q]) => q.kind === "draft.champion"),
	).toBe(false);
});

it("explains the card shortcut in the Caja tooltip of the hint", async () => {
	await board();
	const hint = screen.getByRole("button", { name: "Right click: card" });
	expect(hint.hasAttribute("title")).toBe(false);
	await afterTooltipDelay(() => hover(hint));
	const tooltip = await screen.findByRole("tooltip");
	expect(tooltip.textContent).toBe("Right click: cardEscape closes it.I");
	expect(within(tooltip).getByText("I").tagName).toBe("KBD");
});

it("opens pool tooltips away from the side where the card appears", async () => {
	const { tile } = await board();
	expect(tile.hasAttribute("title")).toBe(false);
	expect(tile.dataset.tooltipSide).toBe("left");
});

it("shows no filler text for a relation without reasons", async () => {
	const { tile } = await board();
	fireEvent.contextMenu(tile);
	const card = within(
		await screen.findByRole("region", { name: "Champion card: Rimefoil" }),
	);
	expect(card.getByText("Champion card").className).toContain("sr-only");
	const synergies = within(
		await card.findByRole("region", { name: "Synergies" }),
	);
	expect(synergies.getByText("Waxblade")).toBeTruthy();
	expect(card.queryByText("No specific interaction listed.")).toBeNull();
});

it("#1183: the card shows the champion's ultimate icon, and nothing without it", async () => {
	cache.icons = true;
	const { tile } = await board();
	fireEvent.contextMenu(tile);
	const card = within(
		await screen.findByRole("region", { name: "Champion card: Rimefoil" }),
	);
	const ult = card.getByRole("img", { name: "Rimefoil's ultimate" });
	expect(ult.querySelector("img")?.getAttribute("src")).toBe(
		"rift-asset://cdragon/ults/rimefoil.png",
	);
	cleanup();
	cache.icons = false;
	const again = await board();
	fireEvent.contextMenu(again.tile);
	const plain = within(
		await screen.findByRole("region", { name: "Champion card: Rimefoil" }),
	);
	expect(plain.queryByRole("img", { name: "Rimefoil's ultimate" })).toBeNull();
});

it("#1493: the ultimate sits in the header under the name, not beside the close button", async () => {
	cache.icons = true;
	const { tile } = await board();
	fireEvent.contextMenu(tile);
	const card = await screen.findByRole("region", {
		name: "Champion card: Rimefoil",
	});
	const ult = within(card).getByRole("img", { name: "Rimefoil's ultimate" });
	const heading = within(card).getByRole("heading", { name: "Rimefoil" });
	const close = within(card).getByRole("button", {
		name: "Close champion card",
	});
	// Under the name, in the same block, with its (generic) name beside the icon.
	const block = heading.parentElement as HTMLElement;
	expect(block.contains(ult)).toBe(true);
	expect(
		heading.compareDocumentPosition(ult) & Node.DOCUMENT_POSITION_FOLLOWING,
	).toBeTruthy();
	expect(
		within(ult.parentElement as HTMLElement).getByText("Ultimate"),
	).toBeTruthy();
	// The close corner only closes: the button holds nothing but its icon.
	expect(close.querySelector("[role=img]")).toBeNull();
});
