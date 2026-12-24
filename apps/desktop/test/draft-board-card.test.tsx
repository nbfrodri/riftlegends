import { readFileSync } from "node:fs";
import { packagedDraftContent, packagedMatchContent } from "@rift-legends/core";
import {
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test } from "vitest";
import { contrast } from "../../../packages/ui-kit/test/colour-vision";
import { ATTRIBUTE_AREAS, areaAverage } from "../src/renderer/attribute-areas";
import { DraftScreen } from "../src/renderer/draft/draft-screen";
import { toBoard } from "./draft-board-kit";
import { renderWithDraftCore } from "./draft-core";
import { fakeAssets } from "./fake-assets";

afterEach(cleanup);

describe("player card (U5)", () => {
	const forgeMid = packagedMatchContent.players.find(
		(p) => p.id === "forge-mid",
	);

	test("#376: clicking a player selects them and shows their 25 attributes by area", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		const kilnara = within(blue).getByRole("button", { name: /Kilnara/ });
		await user.click(kilnara);

		expect(kilnara.getAttribute("aria-pressed")).toBe("true");
		const card = screen.getByRole("group", { name: /Player card/ });
		expect(card.hasAttribute("open")).toBe(true);
		expect(within(card).getByText(/Forge Mid$/)).toBeTruthy();
		for (const area of ["Lane", "Map", "Fight", "Mental", "Team"]) {
			expect(within(card).getByRole("heading", { name: area })).toBeTruthy();
		}
		expect(within(card).getAllByRole("definition")).toHaveLength(25);
		// #680: the scale out of 100 is evident.
		expect(within(card).queryByText("Attributes out of 100")).toBeNull();
		for (const label of ["Vision", "Farming"]) {
			expect(within(card).getByText(label).querySelector("svg")).toBeNull();
		}
		const composure = within(card).getByText("Composure").nextSibling;
		expect(composure?.textContent).toMatch(
			new RegExp(`^${forgeMid?.attributes.composure}`),
		);
	});

	test("lists the player's champion pool with mastery and accessible names", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		await user.click(within(blue).getByRole("button", { name: /Kilnara/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		const pool = within(card).getByRole("region", { name: "Champion pool" });
		const source = packagedDraftContent.players.find(
			(p) => p.id === "forge-mid",
		);
		const entries = within(pool).getAllByRole("listitem");
		const total =
			(source?.mains.length ?? 0) +
			(source?.secondary.length ?? 0) +
			(source?.weak.length ?? 0);
		expect(entries.length).toBeGreaterThan(0);
		expect(entries.length).toBeLessThanOrEqual(total);
		for (const entry of entries)
			expect(entry.getAttribute("aria-label")).toMatch(/, mastery \d+$/);
		expect(within(pool).getByText("Mains")).toBeTruthy();
	});

	test("dims attributes that matter little for the role, with an explanation", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const red = screen.getByRole("region", { name: "Red side Shoal" });
		await user.click(within(red).getByRole("button", { name: /Gullix/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		const roaming = within(card).getByText("Roaming").closest("div");
		expect(roaming?.className).toContain("opacity-75");
		expect(roaming?.textContent).toContain("Matters little for this role");
		const composure = within(card).getByText("Composure").closest("div");
		expect(composure?.className).not.toContain("opacity-75");
	});

	test("colors values on a scale and keeps the level readable without color", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		await user.click(within(blue).getByRole("button", { name: /Kilnara/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		const cells = within(card).getAllByRole("definition");
		const level = (value: number) =>
			value >= 75 ? "High" : value <= 45 ? "Low" : "Medium";
		const composure = within(card).getByText("Composure")
			.nextSibling as Element;
		expect(composure.textContent).toContain(
			level(forgeMid?.attributes.composure ?? 0),
		);
		expect(cells.some((c) => c.className.includes("text-good"))).toBe(true);
		for (const cell of cells)
			expect(cell.textContent).toMatch(/\d+ (High|Medium|Low)/);
	});

	const kilnaraCard = async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		await user.click(within(blue).getByRole("button", { name: /Kilnara/ }));
		return screen.getByRole("group", { name: /Player card/ });
	};
	const fillOf = (value: number) =>
		value >= 75 ? "bg-good" : value <= 45 ? "bg-bad" : "bg-muted";

	test("#558: each area is a card and each attribute has a short bar in its level color, next to its number", async () => {
		const card = await kilnaraCard();
		for (const area of ["Lane", "Map", "Fight", "Mental", "Team"]) {
			const section = within(card)
				.getByRole("heading", { name: area })
				.closest("section");
			expect(section?.className).toMatch(/\bborder\b/);
		}
		const values = within(card).getAllByRole("definition");
		expect(values).toHaveLength(25);
		for (const value of values) {
			const number = Number(value.textContent?.match(/^\d+/)?.[0]);
			const bar = value.querySelector('[data-slot="level-bar"]');
			expect(bar?.getAttribute("aria-hidden")).toBe("true");
			const fill = bar?.firstElementChild as HTMLElement;
			expect(fill.style.width).toBe(`${number}%`);
			expect(fill.className).toContain(fillOf(number));
		}
		const composure = within(card).getByText("Composure").nextSibling;
		expect(composure?.textContent).toMatch(
			new RegExp(`^${forgeMid?.attributes.composure} (High|Medium|Low)$`),
		);
	});

	test("#558: the pool lists each group with its title, and a mastery bar and number under each portrait", async () => {
		const card = await kilnaraCard();
		const pool = within(card).getByRole("region", { name: "Champion pool" });
		const group = (name: string) => within(pool).getByRole("list", { name });
		const entries = [
			["Mains", "Glasswake", 90],
			["Secondary", "Rimefoil", 70],
			["Weak", "Waxblade", 35],
		] as const;
		for (const [title, champion, mastery] of entries) {
			const item = within(group(title)).getByRole("listitem", {
				name: `${champion}, mastery ${mastery}`,
			});
			expect(item.querySelector(`[data-tooltip="${champion}"]`)).not.toBeNull();
			const bar = item.querySelector('[data-slot="mastery-bar"]');
			expect(bar?.getAttribute("aria-hidden")).toBe("true");
			const fill = bar?.firstElementChild as HTMLElement;
			expect(fill.style.width).toBe(`${mastery}%`);
			expect(fill.className).toContain(fillOf(mastery));
			expect(
				item.querySelector('[data-slot="mastery-value"]')?.textContent,
			).toBe(String(mastery));
		}
		// Weak champions are dimmed; the others are not.
		expect(within(group("Weak")).getByRole("listitem").className).toMatch(
			/opacity-/,
		);
		expect(within(group("Mains")).getByRole("listitem").className).not.toMatch(
			/opacity-/,
		);
	});

	test("#858: each area shows the average of its attributes next to its title, on the level scale", async () => {
		const card = await kilnaraCard();
		const attributes = forgeMid?.attributes;
		if (!attributes) throw new Error("expected forge-mid");
		const titles = {
			lane: "Lane",
			map: "Map",
			fight: "Fight",
			mental: "Mental",
			team: "Team",
		};
		const word = (value: number) =>
			value >= 75 ? "High" : value <= 45 ? "Low" : "Medium";
		for (const [area, keys] of ATTRIBUTE_AREAS) {
			const value = areaAverage(attributes, keys);
			const section = within(card)
				.getByRole("heading", { name: titles[area] })
				.closest("section") as HTMLElement;
			const average = section.querySelector('[data-slot="area-average"]');
			expect(average?.textContent).toBe(`Average ${value} ${word(value)}`);
			expect(average?.getAttribute("data-tooltip")).toBe(
				"Average of the area's attributes",
			);
			const color = value >= 75 ? "text-good" : value <= 45 ? "text-bad" : null;
			if (color) expect(average?.className).toContain(color);
		}
	});

	test("#858: each attribute explains what it means in its tooltip", async () => {
		const card = await kilnaraCard();
		const names = within(card).getAllByRole("term");
		expect(names).toHaveLength(25);
		for (const name of names) {
			expect(name.tabIndex).toBe(0);
			expect(name.getAttribute("aria-description")).toContain(
				name.dataset.tooltip,
			);
		}
		const tips = names.map((name) => name.getAttribute("data-tooltip"));
		for (const tip of tips) expect(tip).toMatch(/^[A-Z].{10,}\.$/);
		expect(new Set(tips).size).toBe(25);
		expect(within(card).getByText("Vision").getAttribute("data-tooltip")).toBe(
			"Controls vision to find picks and contest objectives.",
		);
	});

	test("plan 34 (N5): each area lists five attributes; work ethic says it counts in training and scrims", async () => {
		const card = await kilnaraCard();
		const areas = {
			Lane: ["Laning", "Farming", "Waves", "Pressure", "Matchups"],
			Fight: [
				"Teamfights",
				"Mechanics",
				"Positioning",
				"Aggression",
				"Skirmishing",
			],
			Team: [
				"Shotcalling",
				"Communication",
				"Versatility",
				"Work ethic",
				"Teamwork",
			],
		};
		for (const [area, labels] of Object.entries(areas)) {
			const section = within(card)
				.getByRole("heading", { name: area })
				.closest("section") as HTMLElement;
			expect(
				within(section)
					.getAllByRole("term")
					.map(
						(term) =>
							term.querySelector("[aria-hidden]")?.textContent ??
							term.textContent,
					),
			).toEqual(labels);
		}
		// The short label keeps the full name in its tooltip (user, 02-12).
		expect(
			within(card).getByText("Matchups").getAttribute("data-tooltip"),
		).toMatch(/^Matchup knowledge: /);
		expect(
			within(card).getByText("Work ethic").getAttribute("data-tooltip"),
		).toMatch(/^Counts in training and scrims/);
	});

	test("plan 34 (N4): lane pressure and matchup knowledge matter little for a jungler", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		await user.click(within(blue).getByRole("button", { name: /Slagwick/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		for (const label of ["Lane pressure", "Matchups"]) {
			const row = within(card).getByText(label).closest("div");
			expect(row?.className, label).toContain("opacity-75");
		}
		for (const label of ["Skirmishing", "Work ethic", "Teamwork"]) {
			const row = within(card).getByText(label).closest("div");
			expect(row?.className, label).not.toContain("opacity-75");
		}
	});

	test("#858: an attribute that matters little keeps that note above its meaning", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const red = screen.getByRole("region", { name: "Red side Shoal" });
		await user.click(within(red).getByRole("button", { name: /Gullix/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		const roaming = within(card).getByText("Roaming");
		expect(roaming.getAttribute("data-tooltip-heading")).toBe(
			"Matters little for this role",
		);
		expect(roaming.getAttribute("data-tooltip")).toBe(
			"Influences other lanes and ganks.",
		);
	});

	test("#376: hovering or focusing a player does not change the card", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const red = screen.getByRole("region", { name: "Red side Shoal" });
		const gullix = within(red).getByRole("button", { name: /Gullix/ });
		await user.hover(gullix);
		fireEvent.focus(gullix);

		expect(screen.queryByText(/Shoal ADC$/)).toBeNull();
		expect(gullix.getAttribute("aria-pressed")).toBe("false");
	});

	test("#376: the keyboard selects a rival player with Enter or Space; one row is selected at a time", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		const red = screen.getByRole("region", { name: "Red side Shoal" });
		const pressed = () =>
			screen
				.getAllByRole("button", { pressed: true })
				.filter((row) => blue.contains(row) || red.contains(row));
		// Before any choice no player is selected (user request, 03-12).
		expect(pressed()).toEqual([]);

		const gullix = within(red).getByRole("button", { name: /Gullix/ });
		gullix.focus();
		await user.keyboard("{Enter}");
		const card = screen.getByRole("group", { name: /Player card/ });
		expect(within(card).getByText(/Shoal ADC$/)).toBeTruthy();
		expect(
			within(card).getByText("Mechanics").nextSibling?.textContent,
		).toMatch(/^99/);
		expect(pressed()).toEqual([gullix]);
		expect(gullix.className).toMatch(/\baria-pressed:ring-2\b/);

		const pearlin = within(red).getByRole("button", { name: /Pearlin/ });
		pearlin.focus();
		await user.keyboard(" ");
		expect(within(card).getByText(/Shoal Support$/)).toBeTruthy();
		expect(pressed()).toEqual([pearlin]);
	});
});

describe("team logos (#376)", () => {
	test("the score and both columns show each team's logo; without one, its own crest", async () => {
		const user = userEvent.setup();
		const assets = fakeAssets({ state: "ready", version: "1.0" });
		const logo = "rift-asset://logos/teams/forge.png";
		assets.api.teamLogos.mockResolvedValue({ forge: logo });
		await renderWithDraftCore(<DraftScreen />, "en-US", undefined, undefined, {
			assets: assets.api,
		});
		await toBoard(user);
		const score = screen.getByRole("group", { name: "Series score" });
		await waitFor(() => expect(score.querySelector("img")).not.toBeNull());
		expect(
			[...score.querySelectorAll("img")].map((img) => img.getAttribute("src")),
		).toEqual([logo]);
		// Shoal has no logo: its own crest.
		expect(score.querySelectorAll("svg")).toHaveLength(1);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		expect(blue.querySelector("header img")?.getAttribute("src")).toBe(logo);
		const red = screen.getByRole("region", { name: "Red side Shoal" });
		expect(red.querySelector("header img")).toBeNull();
		expect(red.querySelector("header svg")).not.toBeNull();
	});
});

describe("player age", () => {
	test("#1266: the draft card does not show the age", async () => {
		const user = userEvent.setup();
		await renderWithDraftCore(<DraftScreen />);
		await toBoard(user);
		const blue = screen.getByRole("region", { name: "Blue side Forge" });
		await user.click(within(blue).getByRole("button", { name: /Kilnara/ }));
		const card = screen.getByRole("group", { name: /Player card/ });
		expect(within(card).queryByRole("img", { name: "Age unknown" })).toBeNull();
		expect(within(card).queryByText(/\byears?\b/i)).toBeNull();
	});
});

async function openPlayerPanel() {
	const user = userEvent.setup();
	await renderWithDraftCore(<DraftScreen />);
	await toBoard(user);
	const player = within(
		screen.getByRole("region", { name: "Red side Shoal" }),
	).getByRole("button", { name: /Gullix/ });
	await user.click(player);
	return {
		user,
		player,
		card: screen.getByRole("group", { name: /Player card/ }),
	};
}
test("#1839 I9: dimmed text keeps AA contrast on the attribute card", async () => {
	const { card } = await openPlayerPanel();
	const term = within(card).getByText("Roaming");
	const opacity =
		Number(term.closest("div")?.className.match(/opacity-(\d+)/)?.[1]) / 100;
	expect(opacity).toBeLessThan(1);
	const css = readFileSync(
		`${__dirname}/../../../packages/ui-kit/tokens.css`,
		"utf8",
	);
	const token = (key: string) =>
		css.match(new RegExp(`--color-${key}: (#[a-f0-9]+)`))?.[1] ?? "";
	const blend = (front: string, back: string, alpha: number) =>
		"#" +
		[1, 3, 5]
			.map((i) => {
				const channel = (hex: string) =>
					Number.parseInt(hex.slice(i, i + 2), 16);
				return Math.round(channel(front) * alpha + channel(back) * (1 - alpha))
					.toString(16)
					.padStart(2, "0");
			})
			.join("");
	const background = blend(token("surface"), token("panel"), 0.4);
	for (const color of ["muted", "good", "bad", "text"])
		expect(
			contrast(blend(token(color), background, opacity), background),
			color,
		).toBeGreaterThanOrEqual(4.5);
});
test("#1839 I10: Escape inside the player panel restores summary focus and preserves selection", async () => {
	const { user, card, player } = await openPlayerPanel();
	card.querySelector<HTMLElement>("[data-slot=panel-body]")?.focus();
	await user.keyboard("{Escape}");
	expect(card.hasAttribute("open")).toBe(false);
	expect(document.activeElement).toBe(card.querySelector("summary"));
	expect(player.getAttribute("aria-pressed")).toBe("true");
});
