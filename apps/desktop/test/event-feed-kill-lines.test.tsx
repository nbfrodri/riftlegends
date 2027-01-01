import type { AssetStatus, MatchView } from "@rift-legends/contracts";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { EventFeed } from "../src/renderer/match/event-feed";
import type { EventPlayer } from "../src/renderer/match/event-player";
import { fakeAssets } from "./fake-assets";
import { renderInLocale } from "./render-in-locale";

afterEach(cleanup);

const ready: AssetStatus = { state: "ready", version: "15.4.1" };

const player = (
	handle: string,
	champion: string,
	role: EventPlayer["role"],
	side: EventPlayer["side"],
): EventPlayer => ({
	handle,
	champion,
	championName: champion,
	role,
	side,
});

const players = new Map<string, EventPlayer>([
	["b-mid", player("Faker", "ahri", "mid", "blue")],
	["b-jungle", player("Oner", "vi", "jungle", "blue")],
	["r-mid", player("Chovy", "azir", "mid", "red")],
	["r-bot", player("Peyz", "jinx", "bot", "red")],
]);

// A fight with a double kill whose second kill ends a spree (a shutdown).
const fight: MatchView["facts"][number] = {
	type: "match.event",
	game: 1,
	minute: 20,
	second: 0,
	kind: "fight",
	side: "blue",
	zone: "lane-mid",
	kills: [
		{
			killer: "b-mid",
			victim: "r-mid",
			assists: ["b-jungle"],
			fightSecond: 0,
		},
		{
			killer: "b-mid",
			victim: "r-bot",
			assists: [],
			fightSecond: 3,
			multikill: 2,
			shutdown: 450,
		},
	],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
};

const ROLE = /^(Top|Jungle|Mid|ADC|Support)$/;
const CHAMPION = /^(ahri|vi|azir|jinx)$/;

async function renderFeed(
	status: AssetStatus = ready,
	{ fact = fight, locale = "en-US" } = {},
) {
	await renderInLocale(
		<AssetsProvider api={fakeAssets(status).api}>
			<EventFeed
				facts={[fact]}
				second={20 * 60}
				names={{ blue: "T1", red: "Gen.G" }}
				ids={{ blue: "T1", red: "Gen.G" }}
				players={players}
				ended
			/>
		</AssetsProvider>,
		locale,
	);
	return screen.getByRole("listitem");
}

test("#1270: text, portraits and role icons of every feed line share one size", async () => {
	const row = await renderFeed();
	const lines = [
		...row.querySelectorAll<HTMLElement>("[data-kill] > p"),
	] as HTMLElement[];
	expect(lines.length).toBeGreaterThanOrEqual(3);
	for (const line of lines) {
		// One line height for the text, the role icons and the portraits.
		expect(line.className).toMatch(/\bleading-5\b/);
		expect(line.className).toMatch(/\btext-\[14px\]/);
		for (const icon of within(line).getAllByRole("img", { name: ROLE })) {
			expect(icon.getAttribute("width")).toBe("20");
			expect(icon.getAttribute("height")).toBe("20");
		}
		for (const portrait of within(line).getAllByRole("img", {
			name: CHAMPION,
		}))
			expect(portrait.className).toMatch(/\bsize-5\b/);
	}
	// Every line shows at least one portrait, so the check above ran.
	expect(within(row).getAllByRole("img", { name: CHAMPION })).toHaveLength(5);
});

test("#1270: kills and multikills use the official feed icon from the asset cache", async () => {
	const row = await renderFeed();
	await waitFor(() =>
		expect(
			row.querySelectorAll('img[src="rift-asset://cdragon/feed/kill.png"]'),
		).toHaveLength(3),
	);
	// One icon between killer and victim on each kill, one on the multikill.
	const multikill = row.querySelector("[data-multikill]") as HTMLElement;
	expect(
		multikill.querySelector('img[src="rift-asset://cdragon/feed/kill.png"]'),
	).toBeTruthy();
	// The verb is still read aloud.
	expect(row.textContent).toContain("kills");
});

test("#1270: a shutdown shows the gold icon", async () => {
	const row = await renderFeed();
	const shutdown = row.querySelector("[data-shutdown]") as HTMLElement;
	await waitFor(() =>
		expect(shutdown.querySelector("img")?.getAttribute("src")).toBe(
			"rift-asset://cdragon/feed/gold.png",
		),
	);
	expect(shutdown.textContent).toContain("450");
});

test("#1270: without the cache the feed icons fall back to drawn ones", async () => {
	const row = await renderFeed({ state: "missing" });
	await Promise.resolve();
	expect(
		row.querySelector('img[src^="rift-asset://cdragon/feed/"]'),
	).toBeNull();
	expect(row.querySelectorAll("[data-feed-icon=kill]")).toHaveLength(3);
	expect(row.querySelectorAll("[data-feed-icon=gold]")).toHaveLength(1);
});

test("#1272: a kill keeps to one line, cutting long handles with the whole one in the tooltip", async () => {
	const row = await renderFeed();
	const core = row.querySelector("[data-kill] [data-kill-core]") as HTMLElement;
	expect(core.className).toMatch(/\bflex-nowrap\b/);
	const names = [...core.querySelectorAll("b[data-side]")];
	expect(names.map((name) => name.textContent)).toEqual(["Faker", "Chovy"]);
	for (const name of names) {
		expect(name.className).toMatch(/\btruncate\b/);
		expect(name.getAttribute("data-tooltip")).toBe(name.textContent);
	}
});

test("#1317: the victim reads as dead, greyscale portrait and struck name, the killer as is", async () => {
	const row = await renderFeed();
	const core = row.querySelector("[data-kill] [data-kill-core]") as HTMLElement;
	const [killer, victim] = [...core.querySelectorAll("[data-participant]")];
	expect(victim?.getAttribute("data-victim")).not.toBeNull();
	expect(victim?.querySelector("[data-portrait]")?.className).toMatch(
		/\bgrayscale\b/,
	);
	expect(victim?.querySelector("[data-portrait]")?.className).not.toMatch(
		/opacity/,
	);
	const struck = victim?.querySelector("b[data-side]");
	expect(struck?.className).toMatch(/\bline-through\b/);
	expect(struck?.className).toMatch(/\btext-muted\b/);
	expect(struck?.getAttribute("data-tooltip")).toBe("Chovy");
	expect(killer?.getAttribute("data-victim")).toBeNull();
	expect(killer?.innerHTML).not.toMatch(/grayscale|line-through/);
	expect(core.textContent).toContain("Chovy");
});

test.each([
	["es-ES", "Vale menos: murió hace poco (−60 de oro)"],
	["en-US", "Worth less: died recently (−60 gold)"],
])(
	"#2186: in %s, the gold of a kill worth less says why, and only its",
	async (locale, text) => {
		const [first, second] = fight.kills as object[];
		const fact = { ...fight, kills: [{ ...first, discount: 60 }, second] };
		const row = await renderFeed(ready, { fact: fact as never, locale });
		const kills = [...row.querySelectorAll("[data-kill]")];
		expect(
			kills.map((kill) => kill.querySelectorAll("[data-discount]").length),
		).toEqual([1, 0]);
		const note = kills[0]?.querySelector("[data-discount]");
		expect(note?.getAttribute("data-tooltip")).toBe(text);
		expect(note?.querySelector("[data-feed-icon=gold]")).toBeTruthy();
		// The icon alone says nothing to a screen reader.
		expect(note?.textContent).toBe(text);
	},
);

test("#2186: the gold of a kill worth less stays by its victim, before the labels that wrap", async () => {
	const [first] = fight.kills as object[];
	const kill = { ...first, discount: 60, multikill: "double", spree: 5 };
	const row = await renderFeed(ready, {
		fact: { ...fight, kills: [kill] } as never,
	});
	const note = row.querySelector("[data-kill] [data-discount]");
	expect(note?.previousElementSibling?.matches("[data-kill-core]")).toBe(true);
	expect(row.querySelector("[data-multikill]")).toBeTruthy();
});
