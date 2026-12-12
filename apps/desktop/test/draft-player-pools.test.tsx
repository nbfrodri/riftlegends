import { ROLES, type Role } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { PoolChampion } from "../src/renderer/draft/board/champion-pool";
import {
	PlayerPools,
	type PoolsTeam,
} from "../src/renderer/draft/board/player-pools";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Kind = "main" | "secondary" | "weak";
const entry = (champion: string, kind: Kind, mastery: number) => ({
	champion,
	kind,
	mastery,
});

// Two teams, the red one listed with its players out of role order.
const team = (id: string, name: string, roles: readonly Role[]): PoolsTeam => ({
	id,
	name,
	players: roles.map((role) => ({
		id: `${id}-${role}`,
		handle: `${name}${role}`,
		role,
		pool: [
			entry(`${role}-a`, "main", 82),
			entry(`${role}-b`, "secondary", 61),
			entry(`${role}-c`, "weak", 30),
		],
	})),
});
const teams = [
	team("forge", "Forge", ROLES),
	team("shoal", "Shoal", [...ROLES].reverse()),
];

const champion = (
	id: string,
	unavailable: PoolChampion["unavailable"] = null,
): PoolChampion => ({
	id,
	name: id.toUpperCase(),
	roles: [],
	positions: [],
	unavailable,
});
// After a ban, a pick and a champion used in an earlier game (fearless).
const champions = ROLES.flatMap((role) => [
	champion(`${role}-a`),
	champion(`${role}-b`),
	champion(`${role}-c`),
]).map((c) =>
	c.id === "top-a"
		? champion(c.id, "banned")
		: c.id === "mid-a"
			? champion(c.id, "picked")
			: c.id === "bot-b"
				? champion(c.id, "fearless")
				: c,
);

async function renderPools(onSelect = vi.fn(), locale = "en-US") {
	await renderInLocale(
		<PlayerPools
			teams={teams}
			champions={champions}
			selected="jungle-a"
			onSelect={onSelect}
		/>,
		locale,
	);
	return onSelect;
}

const rowOf = (name: string) =>
	screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;

describe("pools tab (#868)", () => {
	test("lists the 10 players by team and role, with their team and position", async () => {
		await renderPools();
		const players = screen
			.getAllByRole("rowheader")
			.map((cell) => cell.textContent);
		expect(players).toEqual([
			...ROLES.map((role) => expect.stringContaining(`Forge${role}`)),
			...ROLES.map((role) => expect.stringContaining(`Shoal${role}`)),
		]);
		expect(
			screen.getByRole("rowheader", { name: "Forgemid, Forge Mid" }),
		).toBeTruthy();
		expect(
			screen.getByRole("rowheader", { name: "Shoalbot, Shoal ADC" }),
		).toBeTruthy();
		expect(
			screen.getAllByRole("columnheader").map((cell) => cell.textContent),
		).toEqual(["Player", "Mains", "Secondary", "Player", "Mains", "Secondary"]);
	});

	test.each([
		["en-US", "Secondary"],
		["es-ES", "Secundarios"],
	])("labels champion columns directly in %s", async (locale, secondaries) => {
		await renderPools(vi.fn(), locale);
		for (const table of screen.getAllByRole("table")) {
			for (const name of ["Mains", secondaries]) {
				const header = within(table).getByRole("columnheader", { name });
				expect(header.closest(".sr-only")).toBeNull();
				expect(
					within(table.parentElement as HTMLElement).getAllByText(name),
				).toEqual([header]);
			}
			const [top] = within(table).getAllByRole("rowheader");
			const cells = within(top?.closest("tr") as HTMLElement).getAllByRole(
				"cell",
			);
			expect(
				cells.map(
					(cell) => within(cell).getByRole("button").dataset.cardChampion,
				),
			).toEqual(["top-a", "top-b"]);
			const backgrounds = cells.map((cell) =>
				[...cell.classList].filter((token) => token.startsWith("bg-")),
			);
			expect(backgrounds[0]).toEqual(backgrounds[1]);
		}
	});

	test("shows mains and secondary champions as portraits with their mastery, never the weak ones", async () => {
		await renderPools();
		const row = rowOf("Forgetop, Forge Top");
		const [mains, secondary] = within(row).getAllByRole("cell");
		const names = (cell: HTMLElement | undefined) =>
			within(cell as HTMLElement)
				.getAllByRole("button")
				.map((b) => b.getAttribute("aria-label"));
		expect(names(mains)).toEqual(["TOP-A, mastery 82. Banned in this game"]);
		expect(names(secondary)).toEqual(["TOP-B, mastery 61"]);
		expect(within(row).queryByRole("button", { name: /TOP-C/ })).toBeNull();
		// The portrait, not the name: the name is the accessible name and tooltip.
		const button = within(row).getByRole("button", { name: /^TOP-B/ });
		expect(button.textContent).not.toContain("TOP-B");
		expect(button.querySelector('[role="img"]')).toBeTruthy();
		expect(
			button.querySelector('[data-slot="mastery-value"]')?.textContent,
		).toBe("61");
	});

	test("greys out what is banned, picked or used with fearless, as the pool does", async () => {
		const user = userEvent.setup();
		await renderPools();
		const cases = [
			["Forgetop, Forge Top", "TOP-A", "Banned in this game"],
			["Shoalmid, Shoal Mid", "MID-A", "Already picked in this game"],
			["Forgebot, Forge ADC", "BOT-B", "Locked: played in an earlier game"],
		] as const;
		for (const [player, name, reason] of cases) {
			const button = within(rowOf(player)).getByRole("button", {
				name: new RegExp(`^${name}`),
			});
			expect(button.getAttribute("aria-label")).toMatch(
				new RegExp(`\\. ${reason}$`),
			);
			expect(button.getAttribute("aria-disabled")).toBe("true");
			expect(
				button
					.querySelector("[data-portrait-frame]")
					?.hasAttribute("data-glow"),
			).toBe(false);
			expect(button.querySelector('[role="img"]')?.className).toContain(
				"bg-[#303744]",
			);
			await user.hover(button);
			const tooltip = await screen.findByRole("tooltip");
			expect(tooltip.textContent).toContain(name);
			expect(tooltip.textContent).toContain(reason);
			await user.unhover(button);
		}
		const free = within(rowOf("Forgemid, Forge Mid")).getByRole("button", {
			name: /^MID-B/,
		});
		expect(free.hasAttribute("aria-disabled")).toBe(false);
		expect(
			free.querySelector("[data-portrait-frame]")?.hasAttribute("data-glow"),
		).toBe(true);
	});

	test("a free champion selects on click and opens the shared card; an unavailable one does not select", async () => {
		const user = userEvent.setup();
		const onSelect = await renderPools();
		const row = rowOf("Forgemid, Forge Mid");
		const free = within(row).getByRole("button", { name: /^MID-B/ });
		expect(free.dataset.cardChampion).toBe("mid-b");
		expect(free.getAttribute("aria-keyshortcuts")).toBe("I");
		expect(free.className).toContain("cursor-pointer");
		await user.click(free);
		expect(onSelect).toHaveBeenCalledWith("mid-b");

		onSelect.mockClear();
		const taken = within(row).getByRole("button", { name: /^MID-A/ });
		expect(taken.className).toContain("cursor-default");
		await user.click(taken);
		expect(onSelect).not.toHaveBeenCalled();
	});

	test("marks the selected champion in every row that has it", async () => {
		await renderPools();
		const selected = screen.getAllByRole("button", { pressed: true });
		expect(selected.map((b) => b.dataset.cardChampion)).toEqual([
			"jungle-a",
			"jungle-a",
		]);
	});
});
