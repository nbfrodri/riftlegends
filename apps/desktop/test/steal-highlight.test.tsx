import type { MapSnapshot, MatchView } from "@rift-legends/contracts";
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { readGame } from "../src/renderer/draft/result-data";
import { GameReport } from "../src/renderer/draft/result-game";
import { EventFeed } from "../src/renderer/match/event-feed";
import type { EventPlayer } from "../src/renderer/match/event-player";
import { RiftMap } from "../src/renderer/match/rift-map";
import { stealAt } from "../src/renderer/match/steals";
import { teamMap } from "../src/renderer/match/team-map";
import { renderInLocale } from "./render-in-locale";

vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useSeriesOptions: () => ({
		champions: [],
		teams: [
			{
				id: "forge",
				name: "Forge",
				players: [{ id: "b-jungle", handle: "Bluejungle" }],
			},
			{
				id: "shoal",
				name: "Shoal",
				players: [{ id: "r-jungle", handle: "Redjungle" }],
			},
		],
	}),
}));

afterEach(cleanup);

const teams = { blue: "Forge", red: "Shoal" };
/** Forge's jungler takes Baron from Shoal, who controlled the pit, at 25:30. */
const steal = (
	opposingSmite: boolean,
): Extract<MatchView["facts"][number], { type: "match.event" }> => ({
	type: "match.event",
	game: 1,
	minute: 26,
	second: 30,
	kind: "baron",
	side: "blue",
	zone: "baron-pit",
	kills: [],
	gold: { blue: 1500, red: 0 },
	chance: 900,
	causes: [{ key: "stealSmite", points: 40 }],
	steal: {
		jungler: "b-jungle",
		controllingSide: "red",
		defenders: 4,
		opposingSmite,
	},
});
const player = (
	handle: string,
	side: "blue" | "red",
	champion: string,
): EventPlayer => ({
	handle,
	side,
	role: "jungle",
	champion,
	championName: champion,
});
const players = new Map([
	["b-jungle", player("Bluejungle", "blue", "Lee Sin")],
	["r-jungle", player("Redjungle", "red", "Vi")],
]);

/** Smite's icon, here its own drawing: no client icons are cached in tests. */
const smite = (element: HTMLElement) =>
	element.querySelector(".lucide-cloud-lightning") !== null &&
	element.querySelector(".lucide-hand-grab") === null;

test.each([
	["es-ES", "Robo", "Aplastar contra", "sin jungla rival"],
	["en-US", "Steal", "Smite vs", "no rival jungler"],
] as const)(
	"#1015: in %s a steal stands out in the feed with its tag and the Smite duel",
	async (locale, tag, duel, alone) => {
		await renderInLocale(
			<EventFeed
				facts={[steal(true), { ...steal(false), minute: 27 }]}
				second={27 * 60}
				names={teams}
				ids={teams}
				players={players}
				ended
			/>,
			locale,
		);
		const [lonely, contested] = screen
			.getAllByRole("listitem")
			.map((row) => row.querySelector<HTMLElement>("[data-steal]"));
		if (!contested || !lonely) throw new Error("missing steal line");
		expect(within(contested).getByText(tag).tagName).toBe("STRONG");
		expect(smite(within(contested).getByText(tag))).toBe(true);
		// The champion portraits fall back to their initials without assets.
		expect(contested.textContent).toContain(`Bluejungle${duel}VIRedjungle`);
		expect(lonely.textContent).toContain(`Bluejungle${alone}`);
		expect(lonely.textContent).not.toContain("Redjungle");
	},
);

test("#1015: the map marks the pit of a steal for a short while", async () => {
	const facts = [steal(true)];
	const at = 25 * 60 + 30;
	expect(stealAt(facts, at - 1)).toBeUndefined();
	expect(stealAt(facts, at)).toEqual({ pit: "baron", side: "blue" });
	expect(stealAt(facts, at + 44)).toEqual({ pit: "baron", side: "blue" });
	expect(stealAt(facts, at + 45)).toBeUndefined();

	const intact = {
		gold: 0,
		kills: 0,
		towers: { top: 0, mid: 0, bot: 0 },
		nexusTowers: 0,
		nexusRespawns: [],
		inhibitors: { top: null, mid: null, bot: null },
		dragons: 0,
		soul: false,
		grubs: 0,
		heralds: 0,
		barons: 0,
		elders: 0,
		buffs: { herald: null, baron: null, elder: null },
	} satisfies MapSnapshot["blue"];
	const views = { blue: teamMap(intact, at), red: teamMap(intact, at) };
	await renderInLocale(
		<RiftMap
			names={teams}
			ids={{ blue: "forge", red: "shoal" }}
			views={views}
			second={at}
			stolen={{ pit: "baron", side: "blue" }}
		/>,
		"es-ES",
	);
	// #1049: the thief is its logo, not its name as text.
	const mark = screen.getByRole("img", { name: "Robo de Forge" });
	expect(mark.textContent).not.toContain("Forge");
	expect(mark.getAttribute("data-tooltip")).toBe("Forge");
	expect(mark.closest("[data-pit]")?.getAttribute("data-pit")).toBe("baron");
	expect(mark.closest("[data-side]")?.getAttribute("data-side")).toBe("blue");
	expect(smite(mark.closest("[data-steal]") as HTMLElement)).toBe(true);
});

const sideAt = (gold: number): MapSnapshot["blue"] => ({
	gold,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	grubs: 0,
	heralds: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
});

test("#1015: the result lists the steal among the key moments and counts it for the jungler", async () => {
	const view: MatchView = {
		game: 1,
		facts: [
			{
				type: "match.started",
				game: 1,
				blue: "forge",
				red: "shoal",
				profiles: {
					blue: {
						phases: { early: 0, mid: 0, late: 0 },
						contests: { lane: 0, jungle: 0, fight: 0, objective: 0, siege: 0 },
					},
					red: {
						phases: { early: 0, mid: 0, late: 0 },
						contests: { lane: 0, jungle: 0, fight: 0, objective: 0, siege: 0 },
					},
				},
			},
			steal(true),
			{
				type: "match.ended",
				game: 1,
				winner: "forge",
				duration: 1800,
				players: ["b", "r"]
					.flatMap((side) =>
						["top", "jungle", "mid", "bot", "support"].map(
							(role) => `${side}-${role}`,
						),
					)
					.map((id) => ({
						player: id,
						champion: "c1",
						team: id.startsWith("b") ? "forge" : "shoal",
						kills: 0,
						deaths: 0,
						assists: 0,
						gold: 0,
						damage: 0,
						participation: 0,
						vision: 0,
						rating: 50,
					})),
				decisive: [],
			},
		],
		snapshots: [0, 1].map((minute) => ({
			minute,
			blue: { ...sideAt(minute * 500) },
			red: { ...sideAt(0) },
			players: [],
		})),
	};
	const game = readGame(view);
	if (!game) throw new Error("missing game result");
	await renderInLocale(
		<GameReport game={game} summary={undefined} showWinner />,
		"es-ES",
	);
	const steals = screen.getByRole("list", { name: "Robos de objetivos" });
	expect(within(steals).getByText("Robo").tagName).toBe("STRONG");
	expect(steals.textContent).toContain("25:30");
	expect(steals.textContent).toContain("Bluejungle roba el barón a Shoal");
	// The jungler is named in the steal line too (#1088): take their row.
	const row = screen
		.getAllByText("Bluejungle")
		.find((name) => !steals.contains(name))
		?.closest("li") as HTMLElement;
	expect(smite(within(row).getByLabelText("1 robo de objetivo"))).toBe(true);
	expect(smite(within(steals).getByText("Robo"))).toBe(true);
	const red = screen.getByText("Redjungle").closest("li") as HTMLElement;
	expect(within(red).queryByLabelText(/robo/)).toBeNull();
	// #1065, #1067, #1082: the steals share a panel with the gold chart; with
	// more of them it scrolls in its column instead of pushing the page past
	// the window; the E2E `quick-draft-results-fit` measures it.
	const disputes = steals.closest("section") as HTMLElement;
	expect(disputes.className).toMatch(/(^| )min-h-0( |$)/);
	expect(disputes.className).toMatch(/(^| )scroll-edge( |$)/);
	expect(within(disputes).getByRole("figure")).toBeTruthy();
	const column = disputes.parentElement?.className ?? "";
	// The differences by role keep 200 px and take what the others leave (#1784).
	expect(disputes.previousElementSibling?.className).toMatch(
		/(^| )min-h-\[200px\] flex-1( |$)/,
	);
	expect(column).toMatch(/(^| )flex flex-col( |$)/);
	// Its content does not set the report's height; the stats do (#380). The
	// column fills a box of its own, so it knows the height to share (#1067).
	expect(column).toMatch(/(^| )absolute inset-0( |$)/);
	expect(disputes.parentElement?.parentElement?.className).toMatch(
		/(^| )relative( |$)/,
	);
});
