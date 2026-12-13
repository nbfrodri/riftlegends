import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
const nexus = (minute: number) => ({
	type: "match.event",
	game: 1,
	minute,
	second: 0,
	kind: "nexus",
	side: "red",
	zone: "base-blue",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	down: { blue: [], red: [] },
});

const feed = (locale: string) =>
	renderInLocale(
		<EventFeed
			facts={Array.from({ length: 15 }, (_, i) => nexus(i + 1)) as never}
			second={30 * 60}
			names={teams}
			ids={teams}
			players={new Map()}
			ended
		/>,
		locale,
	);

test("#1497: «Show earlier events» is a secondary button and still loads more", async () => {
	await feed("en");
	const button = screen.getByRole("button", { name: "Show earlier events" });
	expect(button.getAttribute("data-variant")).toBe("secondary");
	expect(button.className).toContain("border-2");
	expect(button.className).toContain("hover:not-data-disabled:border-text");
	expect(button.className).toContain("press");
	expect(button.className).not.toMatch(/underline/);
	expect(button.querySelector("svg")).toBeNull();
	expect(screen.getAllByRole("listitem")).toHaveLength(12);
	fireEvent.click(button);
	expect(screen.getAllByRole("listitem")).toHaveLength(15);
	expect(
		screen.queryByRole("button", { name: "Show earlier events" }),
	).toBeNull();
});

test("#1497: the button reads in Spanish", async () => {
	await feed("es-ES");
	expect(
		screen.getByRole("button", { name: "Mostrar eventos anteriores" }),
	).toBeTruthy();
});
