import type { MatchView } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { EventFeed } from "../src/renderer/match/event-feed";
import type { EventPlayer } from "../src/renderer/match/event-player";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

type Fact = Extract<MatchView["facts"][number], { type: "match.event" }>;

const player = (
	handle: string,
	role: EventPlayer["role"],
	side: EventPlayer["side"],
): EventPlayer => ({
	handle,
	champion: handle.toLowerCase(),
	championName: handle,
	role,
	side,
});

const players = new Map<string, EventPlayer>([
	["b-top", player("Zeus", "top", "blue")],
	["b-mid", player("Faker", "mid", "blue")],
	["b-bot", player("Gumayusi", "bot", "blue")],
	["r-top", player("Kiin", "top", "red")],
	["r-mid", player("Chovy", "mid", "red")],
	["r-bot", player("Peyz", "bot", "red")],
	["r-support", player("Duro", "support", "red")],
]);

const base = {
	type: "match.event" as const,
	game: 1,
	zone: "baron-pit" as const,
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
};

// Blue wins a fight at 24:00 (game second 1380): blue picks Chovy, red trades
// back on Zeus, blue answers, and blue then cleans up the last two.
const fight: Fact = {
	...base,
	minute: 24,
	second: 0,
	kind: "fight",
	side: "blue",
	kills: [
		{
			killer: "b-mid",
			victim: "r-mid",
			assists: [],
			fightSecond: 0,
			respawnAt: 1420,
		},
		{
			killer: "r-bot",
			victim: "b-top",
			assists: [],
			fightSecond: 4,
			respawnAt: 1420,
		},
		{
			killer: "b-bot",
			victim: "r-bot",
			assists: [],
			fightSecond: 6,
			respawnAt: 1425,
		},
		{
			killer: "b-mid",
			victim: "r-top",
			assists: [],
			fightSecond: 9,
			respawnAt: 1428,
		},
		{
			killer: "b-bot",
			victim: "r-support",
			assists: [],
			fightSecond: 12,
			respawnAt: 1430,
		},
	],
};

// What blue took while red was down, and what came after red was back.
const baron: Fact = {
	...base,
	minute: 24,
	second: 25,
	kind: "baron",
	side: "blue",
	kills: [],
};
const tower: Fact = {
	...base,
	minute: 24,
	second: 40,
	kind: "tower",
	side: "blue",
	zone: "lane-mid",
	tier: 2,
	kills: [],
};
const later: Fact = {
	...base,
	minute: 26,
	second: 0,
	kind: "dragon",
	side: "blue",
	zone: "dragon-pit",
	kills: [],
};

const feed = (second: number, locale = "es-ES") =>
	renderInLocale(
		<EventFeed
			facts={[fight, baron, tower, later]}
			second={second}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={players}
			ended
		/>,
		locale,
	);

const fightRow = () =>
	screen
		.getAllByRole("listitem")
		.find((row) => row.querySelector("[data-phase]")) as HTMLElement;

test("#1272: a fight reads top to bottom by second, each kill with its clock", async () => {
	await feed(27 * 60);
	const times = [...fightRow().querySelectorAll("[data-kill] time")].map(
		(time) => time.textContent,
	);
	expect(times).toEqual(["23:00", "23:04", "23:06", "23:09", "23:12"]);
});

test("#1272: the kills of a fight are grouped by phase under their heading", async () => {
	await feed(27 * 60);
	const row = fightRow();
	const phases = [...row.querySelectorAll<HTMLElement>("[data-phase]")].map(
		(phase) => ({
			phase: phase.dataset.phase,
			heading: within(phase).getByRole("heading").textContent,
			victims: [...phase.querySelectorAll("[data-kill] > p:first-child")].map(
				(line) => line.textContent?.match(/(Chovy|Zeus|Peyz|Kiin|Duro)$/)?.[0],
			),
		}),
	);
	expect(phases.map(({ phase, heading }) => [phase, heading])).toEqual([
		["opening", "Inicio"],
		["exchange", "Intercambio"],
		["cleanup", "Remate"],
		["after", "Objetivo tras la pelea"],
	]);
	expect(phases.slice(0, 3).map(({ victims }) => victims)).toEqual([
		["Chovy"],
		["Zeus", "Peyz"],
		["Kiin", "Duro"],
	]);
	// What the winner took while the losers were still down, in order; the
	// dragon came after they were back and is not part of the fight.
	const after = row.querySelector("[data-phase=after]") as HTMLElement;
	expect(
		[...after.querySelectorAll("li")].map((item) => item.textContent),
	).toEqual([
		expect.stringMatching(/^23:25.*Barón/),
		expect.stringMatching(/^23:40.*Torre/),
	]);
	expect(after.textContent).not.toContain("Dragón");
});

test("#1272: an objective after the fight shows only once it has happened", async () => {
	await feed(23 * 60 + 30);
	const after = fightRow().querySelector("[data-phase=after]") as HTMLElement;
	expect(after.querySelectorAll("li")).toHaveLength(1);
});

test("#1272: a single kill has no phase headings", async () => {
	const pick: Fact = { ...fight, kills: fight.kills.slice(0, 1) };
	await renderInLocale(
		<EventFeed
			facts={[pick]}
			second={27 * 60}
			names={{ blue: "T1", red: "Gen.G" }}
			ids={{ blue: "T1", red: "Gen.G" }}
			players={players}
			ended
		/>,
		"en-US",
	);
	const row = screen.getByRole("listitem");
	expect(within(row).queryByRole("heading", { level: 4 })).toBeNull();
	expect(row.querySelector("[data-kill] time")?.textContent).toBe("23:00");
});

test("#1272: the phases read in English too", async () => {
	await feed(27 * 60, "en-US");
	expect(
		[...fightRow().querySelectorAll("[data-phase] h4")].map(
			(h) => h.textContent,
		),
	).toEqual(["Opening", "Exchange", "Clean-up", "Taken after the fight"]);
});
