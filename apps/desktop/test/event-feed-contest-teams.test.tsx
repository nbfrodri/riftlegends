import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
const ids = { blue: "forge", red: "shoal" };

const dragon = (down: { blue: string[]; red: string[] }) => ({
	type: "match.event",
	game: 1,
	minute: 12,
	second: 0,
	kind: "dragon",
	side: "red",
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [{ key: "numbers", points: 40 }],
	down,
});

const feed = (event: object, locale = "es-ES") =>
	renderInLocale(
		<EventFeed
			facts={[event] as never}
			second={12 * 60}
			names={teams}
			ids={ids}
			players={new Map()}
			ended
		/>,
		locale,
	);

const side = (marker: HTMLElement, team: string) =>
	marker.querySelector(`[data-contest-team=${team}]`) as HTMLElement;

test("#1273: a contest shows each team's logo by its players and marks the one outnumbered", async () => {
	await feed(dragon({ blue: ["top", "jungle"], red: [] }));
	const marker = within(screen.getByRole("listitem")).getByRole("img", {
		name: "Disputaron 3 contra 5: su top y su jungla no estaban disponibles. Forge estaba en inferioridad.",
	});
	const blue = side(marker, "blue");
	const red = side(marker, "red");
	// Each side: its crest, its role icons and how many were up.
	for (const [group, count] of [
		[blue, "3"],
		[red, "5"],
	] as const) {
		expect(group.querySelector("[data-crest]")).toBeTruthy();
		expect(group.querySelector("[data-team]")).toBeTruthy();
		expect(group.querySelector("[data-up]")?.textContent).toBe(count);
	}
	expect(blue.querySelector("[data-crest]")?.getAttribute("data-crest")).toBe(
		"forge",
	);
	expect(red.querySelector("[data-crest]")?.getAttribute("data-crest")).toBe(
		"shoal",
	);
	// Only the side with fewer players is marked, in words too.
	expect("outnumbered" in blue.dataset).toBe(true);
	expect("outnumbered" in red.dataset).toBe(false);
	// The tag sits on its own line under the matchup, which never wraps.
	const matchup = marker.querySelector("[data-matchup]") as HTMLElement;
	expect(matchup.className).toMatch(/\bflex-nowrap\b/);
	expect(matchup.contains(blue) && matchup.contains(red)).toBe(true);
	const tag = marker.querySelector("[data-outnumbered-tag]") as HTMLElement;
	expect(tag.textContent).toBe("En inferioridad");
	expect(matchup.contains(tag)).toBe(false);
});

test("#1273: an even contest marks no side", async () => {
	await feed(dragon({ blue: ["top"], red: ["mid"] }), "en-US");
	const marker = within(screen.getByRole("listitem")).getByRole("img", {
		name: /^Contested 4 against 4/,
	});
	expect(marker.getAttribute("aria-label")).not.toMatch(/outnumbered/);
	expect(marker.querySelectorAll("[data-outnumbered]")).toHaveLength(0);
	expect(marker.querySelector("[data-outnumbered-tag]")).toBeNull();
	expect(marker.querySelectorAll("[data-crest]")).toHaveLength(2);
});

test("#1273: the mark reads in English too", async () => {
	await feed(dragon({ blue: [], red: ["bot"] }), "en-US");
	const marker = within(screen.getByRole("listitem")).getByRole("img", {
		name: /Shoal was outnumbered\.$/,
	});
	expect(marker.querySelector("[data-outnumbered-tag]")?.textContent).toBe(
		"Outnumbered",
	);
	expect("outnumbered" in side(marker, "red").dataset).toBe(true);
});
