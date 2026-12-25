import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
// An objective won with more players alive and better teamfights, against
// the enemy structures, contested 1 against 4 and without three ultimates.
const nexus = {
	type: "match.event",
	game: 1,
	minute: 30,
	second: 18,
	kind: "nexus",
	side: "red",
	zone: "base-blue",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [
		{ key: "numbers", points: 40 },
		{ key: "teamfight", points: 12 },
		{ key: "structures", points: -8 },
	],
	down: { blue: ["top", "jungle", "mid", "bot"], red: ["top"] },
	onCooldown: {
		blue: [
			{ role: "jungle", resource: "ult" },
			{ role: "mid", resource: "ult" },
			{ role: "bot", resource: "ult" },
		],
		red: [{ role: "support", resource: "ult" }],
	},
};

const feed = (locale: string) =>
	renderInLocale(
		<EventFeed
			facts={[nexus] as never}
			second={30 * 60}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
		locale,
	);

test("#1014: an event reads at a glance: short tags, a 1 against 4 marker and role icons, with the whole sentence kept", async () => {
	await feed("es-ES");
	const row = screen.getByRole("listitem");

	// Advantage and disadvantage as short tags, coloured by their sign.
	const causes = within(row).getByRole("img", {
		name: "Ventaja por los jugadores disponibles y las peleas de equipo. Desventaja por las estructuras enemigas destruidas.",
	});
	const tags = (sign: string) =>
		[
			...causes.querySelectorAll<HTMLElement>(
				`[data-sign=${sign}] [data-cause-tag]`,
			),
		].map((tag) => tag.textContent);
	expect(tags("favored")).toEqual(["Disponibles", "Peleas"]);
	expect(tags("against")).toEqual(["Estructuras"]);
	expect(
		causes.querySelector("[data-sign=favored]")?.getAttribute("class"),
	).toMatch(/\btext-good\b/);
	expect(
		causes.querySelector("[data-sign=against]")?.getAttribute("class"),
	).toMatch(/\btext-bad\b/);
	// The tooltip lists the causes by section instead (#1050).
	expect(causes.getAttribute("data-tooltip")).toBe("");

	// Who contested: the numbers and every role icon, the missing ones dimmed.
	const numbers = within(row).getByRole("img", {
		name: "Disputaron 1 contra 4: su top, su jungla, su mid y su ADC no estaban disponibles. Los rivales tampoco tenían a su top. Forge estaba en inferioridad.",
	});
	expect(numbers.getAttribute("data-tooltip")).toBe(
		numbers.getAttribute("aria-label"),
	);
	expect(numbers.textContent).toMatch(/1\s*contra\s*4/);
	const missing = (side: string) =>
		[
			...numbers.querySelectorAll<HTMLElement>(
				`[data-team=${side}] [data-role]`,
			),
		].map(
			(icon) => `${icon.dataset.role}${"missing" in icon.dataset ? "-" : ""}`,
		);
	expect(missing("blue")).toEqual([
		"top-",
		"jungle-",
		"mid-",
		"bot-",
		"support",
	]);
	expect(missing("red")).toEqual(["top-", "jungle", "mid", "bot", "support"]);

	// Ultimates on cooldown as small role icons.
	const ults = within(row).getByRole("img", {
		name: "Forge disputó el objetivo sin las ultis de su jungla, su mid y su ADC. Shoal disputó el objetivo sin la ulti de su support.",
	});
	expect(ults.getAttribute("data-tooltip")).toBe(
		ults.getAttribute("aria-label"),
	);
	const icons = (side: string) =>
		[
			...ults.querySelectorAll<HTMLElement>(
				`[data-resource=ult] [data-team=${side}] [data-role]`,
			),
		].map((icon) => icon.dataset.role);
	expect(icons("blue")).toEqual(["jungle", "mid", "bot"]);
	expect(icons("red")).toEqual(["support"]);

	// None of the long sentences is printed any more, and no middle dot.
	expect(row.textContent).not.toMatch(/Ventaja por|Disputaron|disponibles\./);
	expect(row.textContent).not.toContain("·");
});

test("#1014: the tags read in English too", async () => {
	await feed("en-US");
	const row = screen.getByRole("listitem");
	const causes = within(row).getByRole("img", {
		name: /^Helped by the players available and teamfighting\./,
	});
	expect(
		[...causes.querySelectorAll("[data-cause-tag]")].map((t) => t.textContent),
	).toEqual(["Available", "Teamfights", "Structures"]);
	expect(
		within(row).getByRole("img", { name: /^Contested 1 against 4/ }),
	).toBeTruthy();
});

test("#1014: only the three weightiest causes get a tag; the sentence keeps them all", async () => {
	await renderInLocale(
		<EventFeed
			facts={
				[
					{
						...nexus,
						down: undefined,
						onCooldown: undefined,
						causes: [
							{ key: "vision", points: 5 },
							{ key: "numbers", points: 40 },
							{ key: "gold", points: -3 },
							{ key: "teamfight", points: 12 },
							{ key: "structures", points: -8 },
						],
					},
				] as never
			}
			second={30 * 60}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
		"es-ES",
	);
	const causes = screen.getByRole("img", {
		name: "Ventaja por los jugadores disponibles, las peleas de equipo y la visión. Desventaja por las estructuras enemigas destruidas y el oro del equipo.",
	});
	expect(
		[...causes.querySelectorAll("[data-cause-tag]")].map((t) => t.textContent),
	).toEqual(["Disponibles", "Peleas", "Estructuras"]);
	// The rest unfold from a button beside the tags (#1271).
	expect(screen.getByRole("button", { name: "y 2 más" })).toBeTruthy();
});
