import type { AssetStatus, ChampionCatalog } from "@rift-legends/contracts";
import { loadRealContent } from "@rift-legends/core";
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test } from "vitest";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import type { CoreCommand } from "../src/shared/bridge";
import { boardFixture } from "./draft-board-kit";
import { renderWithDraftCore, seedNextSeries } from "./draft-core";
import { fakeAssets, testCatalog } from "./fake-assets";

afterEach(cleanup);

type User = ReturnType<typeof userEvent.setup>;

const real = loadRealContent();
const realIds = real.draft.champions.map((c) => c.id);
const ready: AssetStatus = { state: "ready", version: "16.23" };

async function setup(
	status: AssetStatus = ready,
	catalog: ChampionCatalog | null = testCatalog(realIds),
	locale = "en-US",
	fixture: Parameters<typeof renderWithDraftCore>[4] = {},
) {
	const assets = fakeAssets(status, catalog);
	const core = await renderWithDraftCore(
		<DraftScreen />,
		locale,
		undefined,
		undefined,
		{ ...fixture, assets: assets.api, content: "real" },
	);
	await waitFor(
		() =>
			expect(
				(
					screen.getByRole("button", {
						name: /Start series|Empezar serie/,
					}) as HTMLButtonElement
				).disabled,
			).toBe(false),
		{ timeout: 8000 },
	);
	return { ...core, assets };
}

/** Real teams by seed, as the setup pairs them by default. */
const bySeed = real.match.teams.slice().sort((a, b) => a.seed - b.seed);

test("starts with real teams and offers no content choice", async () => {
	await setup();
	expect(screen.queryByRole("radio", { name: "Fictional" })).toBeNull();
	expect(
		screen.getByRole("combobox", { name: "My team" }).textContent,
	).toContain(bySeed[0]?.name);
});

describe("real teams (plan 11, A2)", () => {
	test("pairs the two best seeds and groups the snapshot teams by league", async () => {
		const user = userEvent.setup();
		await setup();
		const mine = screen.getByRole("combobox", { name: "My team" });
		expect(mine.textContent).toContain(bySeed[0]?.name);
		expect(
			screen.getByRole("combobox", { name: "Rival team" }).textContent,
		).toContain(bySeed[1]?.name);
		await user.click(mine);
		await screen.findByRole("combobox", { name: "Search team" });
		const leagues = ["LCK", "LPL", "LEC", "LCP", "LCS", "CBLOL"];
		const sizes = leagues.map(
			(league) =>
				within(screen.getByRole("group", { name: league })).getAllByRole(
					"option",
				).length,
		);
		expect(sizes).toEqual(
			leagues.map(
				(league) => bySeed.filter((team) => team.league === league).length,
			),
		);
	});

	test("shows the downloaded league logo in its team selector heading", async () => {
		const user = userEvent.setup();
		const { assets } = await setup();
		const url = "rift-asset://leagues/leagues/cblol.png";
		assets.api.leagueLogos.mockResolvedValue({ CBLOL: url });
		await act(async () => assets.logosChanged());
		await user.click(screen.getByRole("combobox", { name: "My team" }));
		const group = await screen.findByRole("group", { name: "CBLOL" });
		expect(group.querySelector("img")?.getAttribute("src")).toBe(url);
	});

	test("finds a team by typing part of its name", async () => {
		const user = userEvent.setup();
		await setup();
		const target = real.match.teams.find((t) => t.league === "CBLOL");
		if (!target) throw new Error("no CBLOL team");
		await user.click(screen.getByRole("combobox", { name: "My team" }));
		await user.type(
			await screen.findByRole("combobox", { name: "Search team" }),
			target.name.slice(0, 6),
		);
		await user.click(
			screen.getByRole("option", {
				name: (name) => name.startsWith(target.name),
			}),
		);
		expect(
			screen.getByRole("combobox", { name: "My team" }).textContent,
		).toContain(target.name);
	});

	test("starts the series with the real content and its teams", async () => {
		const user = userEvent.setup();
		const core = await setup();
		await user.click(screen.getByRole("button", { name: "Start series" }));
		await screen.findByRole("heading", { level: 1, name: "Side and order" });
		const start = core.sent.find(
			(c) => c.kind === "series.start",
		) as CoreCommand;
		expect(start.payload).toMatchObject({
			content: "real",
			teams: [bySeed[0]?.id, bySeed[1]?.id],
		});
		expect((start.payload as { pool: string[] }).pool).toEqual(realIds);
	});
});

describe("real champions on the board (R4, A3)", () => {
	// The core chooses sides within the series start, so the board opens
	// without the rival's fixed pause on the side screen (#1323).
	async function toBoard(
		user: User,
		locale = "en-US",
		photos: Record<string, string> = {},
	) {
		const { assets } = await setup(
			ready,
			testCatalog(realIds),
			locale,
			boardFixture(),
		);
		// Main emits this when the photos finish downloading.
		assets.api.playerPhotos.mockResolvedValue(photos);
		act(() => assets.photosChanged());
		seedNextSeries();
		await user.click(
			screen.getByRole("button", {
				name: locale === "en-US" ? "Start series" : "Empezar serie",
			}),
		);
		await screen.findByRole("heading", { level: 1, name: "Draft" });
	}

	const pool = (label: string) =>
		within(screen.getByRole("group", { name: label }));

	test.each([
		["en-US", "Champions", "EN"],
		["es-ES", "Campeones", "ES"],
	])(
		"names the champions from the cache in the UI language (%s)",
		async (locale, label, suffix) => {
			const user = userEvent.setup();
			await toBoard(user, locale);
			const [first] = realIds;
			expect(
				await pool(label).findByRole("button", { name: `${first} ${suffix}` }),
			).toBeTruthy();
		},
	);

	test("shows the cached tile art in large slots and the icon in small ones", async () => {
		const user = userEvent.setup();
		await toBoard(user);
		const [first] = realIds;
		const tile = await pool("Champions").findByRole("button", {
			name: `${first} EN`,
		});
		const art = tile.querySelector("img");
		expect(art?.getAttribute("src")).toBe(
			`rift-asset://cdragon/tiles/${first}.jpg`,
		);
		fireEvent.error(art as HTMLImageElement);
		expect(tile.querySelector("img")?.getAttribute("src")).toBe(
			`rift-asset://cdragon/champions/${first}.png`,
		);
		fireEvent.contextMenu(tile);
		const card = await screen.findByRole("region", {
			name: `Champion card: ${first} EN`,
		});
		expect(card.querySelector("img")?.getAttribute("src")).toBe(
			`rift-asset://cdragon/champions/${first}.png`,
		);
	});

	test("marks the attributes the snapshot estimates on the player card", async () => {
		const user = userEvent.setup();
		await toBoard(user);
		const team = bySeed[0];
		const mid = real.draft.players.find(
			(p) => p.team === team?.id && p.role === "mid" && !p.sub,
		);
		// No player is selected until a click (04-12): choose the mid laner.
		await user.click(
			screen.getAllByRole("button", {
				name: new RegExp(mid?.handle ?? ""),
			})[0] as HTMLElement,
		);
		const card = screen.getByRole("group", { name: /Player card/ });
		const stars = [
			...card.querySelectorAll('[data-slot="estimated-mark"]'),
		] as HTMLElement[];
		// The nature's own mark comes with its badge (#1234), not in the
		// attributes, and the draft card does not tell the personality (#1615).
		const attributes = mid?.estimated?.filter(
			(trait) => trait !== "nature" && trait !== "personality",
		);
		expect(stars).toHaveLength(attributes?.length ?? 0);
		expect(stars.length).toBeGreaterThan(0);
		// #398: no fixed legend; the number's tooltip explains it.
		expect(within(card).queryByText(/cannot be measured/)).toBeNull();
		const marks = stars.map((star) => star.closest("dd") as HTMLElement);
		const first = marks[0] as HTMLElement;
		expect(first.textContent).toMatch(/Estimated$/);
		// #858: an estimated value has the level color of a measured one, number
		// and bar; only a small asterisk, hidden from the reader, sets it apart.
		const level = (value: number) =>
			value >= 75 ? "good" : value <= 45 ? "bad" : null;
		for (const [index, mark] of marks.entries()) {
			const star = stars[index] as HTMLElement;
			expect(star.textContent).toBe("*");
			expect(star.parentElement?.tabIndex).toBe(0);
			expect(star.parentElement?.getAttribute("aria-description")).toContain(
				"It cannot be measured with stats",
			);
			expect(star.getAttribute("aria-hidden")).toBe("true");
			expect(mark.className).not.toContain("italic");
			const value = Number(mark.textContent?.match(/^\d+/)?.[0]);
			const fill = mark.querySelector('[data-slot="level-bar"] > *');
			expect(fill?.className).not.toContain("bg-muted/40");
			const color = level(value);
			if (color) {
				expect(mark.className).toContain(`text-${color}`);
				expect(fill?.className).toContain(`bg-${color}`);
			}
		}
		await user.hover(first.firstElementChild as HTMLElement);
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toBe(
			"EstimatedIt cannot be measured with stats",
		);
	});

	const mid = real.draft.players.find(
		(p) => p.team === bySeed[0]?.id && p.role === "mid" && !p.sub,
	);

	test("shows the real player's cached photo and falls back to a named silhouette on error", async () => {
		const photo = "rift-asset://photos/players/mid.png";
		const user = userEvent.setup();
		await toBoard(user, "en-US", { [mid?.id ?? ""]: photo });
		// No player is selected until a click (04-12): choosing the mid opens the card.
		await user.click(
			screen.getAllByRole("button", {
				name: new RegExp(mid?.handle ?? ""),
			})[0] as HTMLElement,
		);
		const card = screen.getByRole("group", { name: /Player card/ });
		const portrait = await within(card).findByRole("img", {
			name: `Portrait of ${mid?.handle}`,
		});
		expect(portrait.tagName).toBe("IMG");
		expect(portrait.getAttribute("src")).toBe(photo);
		fireEvent.error(portrait);
		expect(
			within(card).getByRole("img", { name: `Portrait of ${mid?.handle}` })
				.tagName,
		).toBe("svg");
	});

	test("shows an accessible silhouette when the real player has no photo", async () => {
		const user = userEvent.setup();
		await toBoard(user);
		// No player is selected until a click (04-12): choosing the mid opens the card.
		await user.click(
			screen.getAllByRole("button", {
				name: new RegExp(mid?.handle ?? ""),
			})[0] as HTMLElement,
		);
		const card = screen.getByRole("group", { name: /Player card/ });
		expect(
			within(card).getByRole("img", { name: `Portrait of ${mid?.handle}` })
				.tagName,
		).toBe("svg");
	});
});
