import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import type { EventPlayer } from "../src/renderer/match/event-player";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
const player = (
	handle: string,
	side: "blue" | "red",
	role: EventPlayer["role"],
): EventPlayer => ({
	handle,
	side,
	role,
	champion: "Ahri",
	championName: "Ahri",
});
const players = new Map([
	["b-top", player("Bluetop", "blue", "top")],
	["r-top", player("Redtop", "red", "top")],
]);
const event = {
	type: "match.event",
	game: 1,
	minute: 2,
	second: 18,
	kind: "lane",
	side: "blue",
	zone: "lane-top",
	kills: [{ killer: "b-top", victim: "r-top", assists: [] }],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
};

// #1088: a player's name is read in the colour of their team; the side colours
// meet AA on the panel (tokens test T2).
test("#1088: the killer is named in their team's colour; the victim keeps their side but reads greyed out (#1317)", async () => {
	await renderInLocale(
		<EventFeed
			facts={[event] as never}
			second={200}
			names={teams}
			ids={teams}
			players={players}
			ended
		/>,
		"en-US",
	);
	const kill = screen.getByRole("listitem").querySelector("[data-kill]");
	if (!kill) throw new Error("missing kill line");
	const killer = within(kill as HTMLElement).getByText("Bluetop");
	expect(killer.getAttribute("data-side")).toBe("blue");
	expect(killer.className).toMatch(/\btext-\(--side\)/);
	const victim = within(kill as HTMLElement).getByText("Redtop");
	expect(victim.getAttribute("data-side")).toBe("red");
	expect(victim.className).toMatch(/\btext-muted\b/);
});
