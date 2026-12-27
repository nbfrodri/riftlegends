import type { SeriesOptions, SeriesSummary } from "@rift-legends/contracts";
import {
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { GameResult } from "../src/renderer/draft/result-data";
import { GameReport } from "../src/renderer/draft/result-game";
import { SeriesResult } from "../src/renderer/draft/result-screen";
import {
	SeriesBanner,
	SeriesReport,
} from "../src/renderer/draft/result-series";
import { renderInLocale } from "./render-in-locale";

const logos: Record<string, string> = {
	forge: "rift-asset://logos/teams/forge.png",
};
const photos: Record<string, string> = {
	"f-mid": "rift-asset://photos/players/f-mid.png",
};
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	useTeamLogoSrc: (id: string) => logos[id],
	usePlayerPhotos: () => (id: string) => photos[id],
	useAssetSrc: (_source: string, path: string) =>
		`rift-asset://cdragon/${path}`,
}));

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
const handles: Record<string, string> = Object.fromEntries(
	["f", "s"].flatMap((team) =>
		roles.map((role) => [
			`${team}-${role}`,
			`${team === "f" ? "Forge" : "Shoal"}${role}`,
		]),
	),
);
const options = {
	champions: [
		{ id: "ahri", name: "Ahri" },
		{ id: "lux", name: "Lux" },
		{ id: "zed", name: "Zed" },
	],
	teams: [
		{
			id: "forge",
			name: "Forge",
			players: roles.map((role) => ({
				id: `f-${role}`,
				handle: handles[`f-${role}`],
			})),
		},
		{
			id: "shoal",
			name: "Shoal",
			players: roles.map((role) => ({
				id: `s-${role}`,
				handle: handles[`s-${role}`],
			})),
		},
	],
} as unknown as SeriesOptions;
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useDraftSession: () => ({ options, restart: vi.fn() }),
	useSeriesOptions: () => options,
	useDraftContent: () => "real",
}));

afterEach(cleanup);

/** A game where forge is blue in odd maps; mids play `mid` (forge) and `zed`. */
const game = (n: number, winner: string, mid: string): GameResult => {
	const blue = n % 2 ? "forge" : "shoal";
	const red = blue === "forge" ? "shoal" : "forge";
	const side = (team: string) => (team === blue ? "blue" : "red");
	const lines = [blue, red].flatMap((team) =>
		roles.map((role) => ({
			player: `${team[0]}-${role}`,
			team,
			side: side(team),
			role,
			champion:
				role === "mid" ? (team === "forge" ? mid : "zed") : `${team}-${role}`,
			kills: 0,
			deaths: 0,
			assists: 0,
			gold: 0,
			damage: 0,
			participation: 0,
			vision: 40,
			rating: role === "mid" && team === "forge" && n === 2 ? 90 : 50,
		})),
	);
	return {
		game: n,
		blue,
		red,
		winner,
		duration: 1500 + n * 60,
		lines,
		kills: { blue: 10, red: 5 },
		disputes: [
			{
				type: "match.event",
				game: n,
				minute: 20 + n,
				second: 5,
				kind: "baron",
				side: side(winner),
				zone: "baron-pit",
				kills: [],
				gold: { blue: 0, red: 0 },
				chance: 4000,
				causes: [],
			},
		],
	} as GameResult;
};
// Victory for Forge 2–1; the forge mid plays Ahri twice and Lux once (its best game).
const games = [
	game(1, "forge", "ahri"),
	game(2, "shoal", "lux"),
	game(3, "forge", "ahri"),
];
const summary: SeriesSummary = {
	mvp: {
		player: "f-mid",
		team: "forge",
		champions: ["ahri", "lux", "ahri"],
		rating: 633,
		kills: 9,
		deaths: 2,
		assists: 14,
		participation: 6500,
		games: 3,
	},
	// Forge's mid leads by 20 in every game, whichever side Forge is on.
	lanes: games.map((g) => {
		const sign = g.blue === "forge" ? 1 : -1;
		return {
			game: g.game,
			lines: roles.map((role) => ({
				role,
				rating: role === "mid" ? 20 * sign : 0,
				gold: role === "mid" ? 800 * sign : 0,
				favored: role === "mid" ? (sign > 0 ? "blue" : "red") : null,
				gap: role === "mid",
			})),
		};
	}),
};

test("the series winner shows its logo, and its own crest without one", async () => {
	await renderInLocale(
		<SeriesBanner games={games} teams={["forge", "shoal"]} />,
	);
	const banner = screen.getByRole("region", { name: "Series winner" });
	expect(within(banner).getByText("Victory for Forge")).toBeTruthy();
	const crest = banner.querySelector("[data-crest]");
	const logo = crest?.querySelector("img");
	expect(logo?.getAttribute("src")).toBe(logos.forge);
	fireEvent.error(logo as Element);
	expect(crest?.querySelector("img")).toBeNull();
	expect(crest?.querySelector("svg")).toBeTruthy();
	cleanup();
	await renderInLocale(
		<SeriesBanner
			games={games.map((g) => ({ ...g, winner: "shoal" }))}
			teams={["forge", "shoal"]}
		/>,
	);
	const other = screen.getByRole("region", { name: "Series winner" });
	const otherCrest = other.querySelector("[data-crest]");
	expect(otherCrest?.querySelector("img")).toBeNull();
	expect(otherCrest?.querySelector("svg")).toBeTruthy();
});

// #873, #1499: in the draft's result the final score is segmented lanes in the
// series' order, with the digits; the competition's series view keeps the number.
test("the banner shows the final score as segmented lanes when it knows the format", async () => {
	await renderInLocale(
		<SeriesBanner games={games} format="bo3" teams={["forge", "shoal"]} />,
	);
	const banner = screen.getByRole("region", { name: "Series winner" });
	const score = within(banner).getByRole("img", {
		name: "Series: Forge 2 to 1 Shoal, best of 3",
	});
	expect(within(banner).getByText("2 – 1")).toBeTruthy();
	expect(score.querySelector("img")?.getAttribute("src")).toBe(logos.forge);
	expect(score.querySelector("[data-crest] svg")).toBeTruthy();
	expect(score.textContent).not.toMatch(/Forge|Shoal/);
	const won = banner.querySelectorAll("[data-wins] [data-won]");
	expect(won).toHaveLength(3);
	cleanup();
	await renderInLocale(
		<SeriesBanner games={games} teams={["shoal", "forge"]} />,
	);
	expect(
		screen.getByRole("img", { name: "Series: Shoal 1 to 2 Forge" }).textContent,
	).toBe("1 – 2");
});

const objectives = {
	blue: { towers: 9, dragons: 3, barons: 1 },
	red: { towers: 4, dragons: 1, barons: 0 },
};

/** Map 1 with some numbers worth comparing: Forge is blue. */
const tuned = (): GameResult => {
	const base = game(1, "forge", "ahri");
	return {
		...base,
		objectives,
		lines: base.lines.map((line, i) => ({
			...line,
			kills: i,
			deaths: 1,
			assists: 2,
			gold: 10000 + i * 100,
			damage: i === 7 ? 30000 : 10000 + i * 1000,
		})),
	};
};

// #1080: the team summary of the broadcasts, the two values of each label face to face.
test("the team summary faces the teams' totals with their logos, blue on the left", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const table = within(screen.getByRole("table", { name: "Team summary" }));
	const [left, right] = table.getAllByRole("columnheader");
	expect(left?.textContent).toBe("Forge");
	expect(left?.querySelector("[data-crest] img")?.getAttribute("src")).toBe(
		logos.forge,
	);
	expect(right?.textContent).toBe("Shoal");
	expect(right?.querySelector("[data-crest] svg")).toBeTruthy();
	const row = (label: string) =>
		within(table.getByRole("row", { name: new RegExp(label) }));
	const values = (label: string) =>
		row(label)
			.getAllByRole("cell")
			.map((c) => c.textContent);
	expect(values("Kills")).toEqual(["10", "5"]);
	expect(values("Gold")).toEqual(["51,000", "53,500"]);
	expect(values("Towers")).toEqual(["9", "4"]);
	expect(values("Dragons")).toEqual(["3", "1"]);
	expect(values("Barons")).toEqual(["1", "0"]);
	// The higher value stands out; a tie highlights none.
	expect(
		row("Towers").getAllByRole("cell")[0]?.querySelector("[data-lead]"),
	).toBeTruthy();
	expect(
		row("Towers").getAllByRole("cell")[1]?.querySelector("[data-lead]"),
	).toBeNull();
});

test("each summary row shows only its icon, named and with a tooltip (#1083)", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const table = within(screen.getByRole("table", { name: "Team summary" }));
	const user = userEvent.setup();
	for (const label of ["Kills", "Gold", "Towers", "Dragons", "Barons"]) {
		const header = table
			.getByRole("row", { name: new RegExp(label) })
			.querySelector("th") as HTMLElement;
		// The name stays for screen readers, hidden; nothing else is written.
		const visible = [...header.querySelectorAll("*")]
			.filter((el) => el.children.length === 0 && el.textContent)
			.filter((el) => !el.closest(".sr-only"));
		expect(visible, `${label} has no visible text`).toEqual([]);
		expect(header.querySelector(".sr-only")?.textContent).toBe(label);
		const trigger = header.querySelector("[data-tooltip]") as HTMLElement;
		expect(trigger.dataset.tooltip).toBe(label);
		expect(trigger.getAttribute("tabindex")).toBe("0");
		expect(trigger.querySelector("svg, img")).toBeTruthy();
	}
	const trigger = table
		.getByRole("row", { name: /Towers/ })
		.querySelector("[data-tooltip]") as HTMLElement;
	await user.hover(trigger);
	expect((await screen.findByRole("tooltip")).textContent).toBe("Towers");
});

test("without objective counts, the summary keeps kills and gold", async () => {
	await renderInLocale(
		<GameReport game={game(1, "forge", "ahri")} summary={summary} showWinner />,
	);
	const table = within(screen.getByRole("table", { name: "Team summary" }));
	expect(table.getByRole("row", { name: /Kills/ })).toBeTruthy();
	expect(table.queryByRole("row", { name: /Towers/ })).toBeNull();
});

// #1080: damage to champions, a bar per player grouped by team.
test("damage to champions has a bar per player, the biggest filling the track", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const list = screen.getByRole("list", { name: "Damage to champions" });
	const items = within(list).getAllByRole("listitem");
	expect(items).toHaveLength(10);
	// Forge (blue) first, then Shoal.
	expect(items[0]?.textContent).toContain("Forgetop");
	expect(items[5]?.textContent).toContain("Shoaltop");
	// Map 1, index 7 deals the most: 30,000.
	const bars = items.map((item) =>
		item.querySelector<HTMLElement>("[data-bar]"),
	);
	expect(bars[7]?.style.width).toBe("100%");
	expect(bars[0]?.style.width).toBe("33%");
	expect(items[7]?.textContent).toContain("30,000");
	expect(items[0]?.textContent).toContain("0/1/2");
	expect(bars[0]?.getAttribute("data-side")).toBe("blue");
	expect(bars[5]?.getAttribute("data-side")).toBe("red");
	// The champion is an icon, never its name or a flag.
	expect(
		within(items[0] as HTMLElement).getByRole("img", { name: "forge-top" }),
	).toBeTruthy();
	expect(items[0]?.querySelector("svg[aria-label='Spain']")).toBeNull();
});

// #1079: the full table has the player, role and champion icon, no flag, no champion name.
test("All stats opens the table by team, with no flag and no champion name", async () => {
	await renderInLocale(
		<GameReport game={game(2, "forge", "lux")} summary={summary} showWinner />,
	);
	expect(screen.queryByRole("table", { name: "Map 2 stats" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const table = within(
		await screen.findByRole("table", { name: "Map 2 stats" }),
	);
	// Map 2: Shoal is blue, so it comes first.
	const [top, bottom] = table.getAllByRole("rowgroup");
	expect(top?.getAttribute("aria-label")).toBe("Shoal");
	expect(top?.querySelector("[data-crest] svg")).toBeTruthy();
	expect(bottom?.getAttribute("aria-label")).toBe("Forge");
	expect(bottom?.querySelector("[data-crest] img")?.getAttribute("src")).toBe(
		logos.forge,
	);
	expect(table.queryByText("Ahri")).toBeNull();
	expect(table.queryByText("Lux")).toBeNull();
	expect(table.getByText("Forgemid")).toBeTruthy();
	expect(table.getAllByRole("img", { name: "Lux" })).toHaveLength(1);
	fireEvent.click(screen.getByRole("button", { name: "Close" }));
});

test.each(["forge", "shoal"])(
	"the map winner %s is named in words, with its logo, in its colour",
	async (team) => {
		await renderInLocale(
			<GameReport game={game(1, team, "ahri")} summary={summary} showWinner />,
		);
		const name = team === "forge" ? "Forge" : "Shoal";
		const victory = screen.getByRole("heading", {
			name: `Victory for ${name}`,
		});
		expect(victory.textContent).toContain(`Victory for ${name}`);
		expect(
			victory.querySelector(team === "forge" ? "img" : "svg"),
		).toBeTruthy();
		// Map 1: Forge is blue.
		expect(victory.className).toContain(
			team === "forge" ? "text-side-blue" : "text-side-red",
		);
	},
);

// The series header puts the teams in a fixed order; every map follows it.
test("with a left team, every part of the map puts it on the left", async () => {
	// Map 2: Shoal is blue, but Forge heads the series.
	const two = game(2, "forge", "lux");
	await renderInLocale(
		<GameReport game={two} summary={summary} showWinner leftTeam="forge" />,
	);
	const summaryHeads = within(
		screen.getByRole("table", { name: "Team summary" }),
	).getAllByRole("columnheader");
	expect(summaryHeads.map((h) => h.textContent)).toEqual(["Forge", "Shoal"]);
	// Each team keeps its own colour.
	expect(summaryHeads[0]?.className).toContain("text-side-red");
	const items = within(
		screen.getByRole("list", { name: "Damage to champions" }),
	).getAllByRole("listitem");
	expect(items.filter((i) => i.querySelector("[data-bar]"))).toHaveLength(10);
	expect(
		items.find((i) => i.querySelector("[data-bar]"))?.textContent,
	).toContain("Forgetop");
	const heads = screen
		.getAllByRole("columnheader", { hidden: true })
		.filter((h) => h.hasAttribute("data-side"));
	expect(heads.map((h) => h.textContent)).toEqual(["Forge", "Shoal"]);
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const groups = within(
		await screen.findByRole("table", { name: "Map 2 stats" }),
	).getAllByRole("rowgroup");
	expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual([
		"Forge",
		"Shoal",
	]);
});

// #1499: a Bo3 where the user's team (Shoal) plays red, blue and red: it
// stays on the left of the banner, the series tab and every map tab, and
// each map paints each team with the side it really played.
test.each(["bo3", undefined] as const)(
	"the user's team stays on the left of every tab while it changes sides (format %s)",
	async (format) => {
		await renderInLocale(
			<SeriesResult
				games={games}
				summary={summary}
				format={format}
				teams={["shoal", "forge"]}
			/>,
		);
		const banner = screen.getByRole("region", { name: "Series winner" });
		const score = within(banner).getByRole("img", { name: /^Series: / });
		expect(score.getAttribute("aria-label")).toMatch(
			/^Series: Shoal 1 to 2 Forge/,
		);
		expect(score.textContent).toBe("1 – 2");
		// Forge won the last map on blue.
		expect(within(banner).getByRole("heading").className).toMatch(
			/\btext-side-blue\b/,
		);
		const recap = within(screen.getByRole("table", { name: "Series recap" }));
		const rows = recap.getAllByRole("row").slice(1);
		expect(rows.map((row) => row.textContent?.match(/\d – \d/)?.[0])).toEqual([
			"0 – 1",
			"1 – 1",
			"1 – 2",
		]);
		expect(
			rows.map((row) =>
				row.querySelector("[data-winner]")?.getAttribute("data-side"),
			),
		).toEqual(["blue", "blue", "blue"]);
		for (const [tab, shoal] of [
			["Map 1", "text-side-red"],
			["Map 2", "text-side-blue"],
			["Map 3", "text-side-red"],
		] as const) {
			fireEvent.click(screen.getByRole("tab", { name: tab }));
			const heads = within(
				screen.getByRole("table", { name: "Team summary" }),
			).getAllByRole("columnheader");
			expect(heads.map((h) => h.textContent)).toEqual(["Shoal", "Forge"]);
			expect(heads[0]?.className).toContain(shoal);
		}
	},
);

// DPM: damage per minute, whole numbers, next to the damage.
test("the damage block and the table give each player's DPM", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const items = within(
		screen.getByRole("list", { name: "Damage to champions" }),
	)
		.getAllByRole("listitem")
		.filter((i) => i.querySelector("[data-bar]"));
	// 30,000 damage in 26 minutes.
	expect(items[7]?.textContent).toContain("1,154");
	expect(items[0]?.textContent).toContain("385");
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const table = within(
		await screen.findByRole("table", { name: "Map 1 stats" }),
	);
	expect(table.getAllByRole("columnheader", { name: "DPM" })).toHaveLength(2);
	expect(table.getByText("1,154")).toBeTruthy();
});

// #1370 review: the label of a numeric column sits at the centre of its values;
// its icon hangs out to the side instead of pushing the text off-centre.
test("all stats centres every numeric header and value, with the icons out of the text's way", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const table = await screen.findByRole("table", { name: "Map 1 stats" });
	const heads = [...table.querySelectorAll("th[scope=col]")];
	expect(heads.length).toBeGreaterThan(0);
	for (const head of heads) {
		expect(head.className).toMatch(/\btext-center\b/);
		// The vision column is its icon alone, centred on its own.
		if (head.querySelector(".sr-only")) continue;
		for (const icon of head.querySelectorAll("svg, img"))
			expect(icon.parentElement?.className, `${head.textContent} icon`).toMatch(
				/\babsolute\b/,
			);
	}
	const row = table.querySelector("tbody tr:nth-child(2)");
	const cells = [...(row?.querySelectorAll("td") ?? [])];
	expect(cells.length).toBeGreaterThan(8);
	for (const cell of cells) expect(cell.className).toMatch(/\btext-center\b/);
});

test("all stats shows each player's final level and generic items, with no invented legacy values", async () => {
	const base = tuned();
	const game: GameResult = {
		...base,
		lines: base.lines.map((line) =>
			line.player === "f-top"
				? { ...line, level: 17, items: ["fighter", "boots"] }
				: line.player === "s-top"
					? { ...line, level: 15, items: ["tank", "boots", "magicResist"] }
					: line,
		),
	};
	await renderInLocale(
		<GameReport game={game} summary={summary} showWinner />,
		"es-ES",
	);
	fireEvent.click(
		screen.getByRole("button", { name: "Todas las estadísticas" }),
	);
	const table = within(
		await screen.findByRole("table", { name: "Estadísticas del mapa 1" }),
	);
	const player = (handle: string) => {
		const row = table
			.getByRole("rowheader", { name: new RegExp(handle) })
			.closest("tr");
		if (!row) throw new Error("missing player row");
		return within(row);
	};

	expect(player("Forgetop").getByText("Nv. 17")).toBeTruthy();
	expect(
		player("Forgetop").getByRole("img", { name: "Luchador" }),
	).toBeTruthy();
	expect(player("Shoaltop").getByText("Nv. 15")).toBeTruthy();
	expect(
		player("Shoaltop").getByRole("img", { name: "Resistencia mágica" }),
	).toBeTruthy();
	expect(
		player("Forgemid").queryByRole("group", { name: /objetos/i }),
	).toBeNull();
	expect(player("Forgemid").queryByText(/^Nv\./)).toBeNull();
});

// #1174: CS and CS per minute of each player, as the broadcasts show them.
test.each([
	["en-US", "All stats", "Map 1 stats", ["8.5", "1.1"]],
	[
		"es-ES",
		"Todas las estadísticas",
		"Estadísticas del mapa 1",
		["8,5", "1,1"],
	],
])(
	"the %s table gives each player's CS and CS per minute",
	async (locale, open, name, perMinute) => {
		const base = tuned();
		// 26 minutes: 221 CS are 8.5 a minute and 28 are 1.08.
		const game = {
			...base,
			lines: base.lines.map((line, i) => ({
				...line,
				cs: i === 0 ? 221 : i === 4 ? 28 : 200,
			})),
		};
		await renderInLocale(
			<GameReport game={game} summary={summary} showWinner />,
			locale,
		);
		fireEvent.click(screen.getByRole("button", { name: open }));
		const table = within(await screen.findByRole("table", { name }));
		expect(table.getAllByRole("columnheader", { name: "CS" })).toHaveLength(2);
		expect(table.getAllByRole("columnheader", { name: "CS/min" })).toHaveLength(
			2,
		);
		const cells = (handle: string) =>
			within(
				table
					.getByRole("rowheader", { name: new RegExp(handle) })
					.closest("tr") as HTMLElement,
			)
				.getAllByRole("cell")
				.map((cell) => cell.textContent);
		expect(cells("Forgetop").slice(1, 3)).toEqual(["221", perMinute[0]]);
		expect(cells("Forgesupport").slice(1, 3)).toEqual(["28", perMinute[1]]);
	},
);

// #1300: gold difference at 15:00 and solo kills of each player, as pro play
// shows them; a dash for a map that ended before 15:00.
test.each([
	["en-US", "All stats", "Map 1 stats", ["+500", "-500"]],
	[
		"es-ES",
		"Todas las estadísticas",
		"Estadísticas del mapa 1",
		["+500", "-500"],
	],
])(
	"the %s table gives each player's GD@15 and solo kills",
	async (locale, open, name, gd) => {
		const base = tuned();
		const game = {
			...base,
			lines: base.lines.map((line, i) => ({
				...line,
				...(i === 0 && { gd15: 500, soloKills: 2 }),
				...(i === 5 && { gd15: -500, soloKills: 0 }),
			})),
		};
		await renderInLocale(
			<GameReport game={game} summary={summary} showWinner />,
			locale,
		);
		fireEvent.click(screen.getByRole("button", { name: open }));
		const table = within(await screen.findByRole("table", { name }));
		expect(table.getAllByRole("columnheader", { name: "GD@15" })).toHaveLength(
			2,
		);
		expect(
			table.getAllByRole("columnheader", { name: "Solo kills" }),
		).toHaveLength(2);
		const cells = (handle: string) =>
			within(
				table
					.getByRole("rowheader", { name: new RegExp(handle) })
					.closest("tr") as HTMLElement,
			)
				.getAllByRole("cell")
				.map((cell) => cell.textContent);
		expect(cells("Forgetop").slice(-3, -1)).toEqual([gd[0], "2"]);
		expect(cells("Shoaltop").slice(-3, -1)).toEqual([gd[1], "0"]);
		expect(cells("Forgejungle").slice(-3, -1)).toEqual(["—", "—"]);
	},
);

test("without a CS the table shows a dash", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const table = within(
		await screen.findByRole("table", { name: "Map 1 stats" }),
	);
	const row = table.getByRole("rowheader", { name: /Forgetop/ }).closest("tr");
	const cells = within(row as HTMLElement)
		.getAllByRole("cell")
		.map((cell) => cell.textContent);
	expect(cells.slice(1, 3)).toEqual(["—", "—"]);
});

// Each team heads its own group, with the labels over its own players.
test("the damage block groups the teams under a header with logo, name and labels", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const list = screen.getByRole("list", { name: "Damage to champions" });
	const heads = Array.from(list.querySelectorAll("[data-team-head]"));
	expect(heads.map((h) => h.textContent)).toEqual([
		expect.stringContaining("Forge"),
		expect.stringContaining("Shoal"),
	]);
	for (const head of heads) {
		expect(head.querySelector("[data-crest]")).toBeTruthy();
		expect(head.textContent).toContain("K/D/A");
		expect(head.textContent).toContain("Damage");
		expect(head.textContent).toContain("DPM");
	}
	// A single game keeps K/D/A, with the KDA ratio in its tooltip (#1729).
	const kda = list.querySelector('[data-col="kda"] [data-tooltip]');
	expect(kda?.textContent).toMatch(/^\d+\/\d+\/\d+$/);
	expect(kda?.getAttribute("data-tooltip")).toMatch(/^\d+\.\d$/);
	// A role icon per player.
	const rows = Array.from(list.querySelectorAll("li")).filter((i) =>
		i.querySelector("[data-bar]"),
	);
	for (const row of rows)
		expect(row.firstElementChild?.querySelector("svg, img")).toBeTruthy();
});

test("the MVP shows the player's photo and one champion icon per map, named by map and champion (#1295)", async () => {
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={vi.fn()}
			teams={["forge", "shoal"]}
		/>,
	);
	const mvp = screen.getByRole("region", { name: "Series MVP" });
	const photo = within(mvp).getByRole("img", { name: "Portrait of Forgemid" });
	expect(photo.getAttribute("src")).toBe(photos["f-mid"]);
	// A player can play several champions in a series: one icon per map played.
	for (const [map, champion] of [
		[1, "Ahri"],
		[2, "Lux"],
		[3, "Ahri"],
	] as const) {
		const icon = within(mvp).getByRole("img", {
			name: `${champion} in map ${map}`,
		});
		expect(icon.parentElement?.textContent).toContain(String(map));
	}
	// No sentence: the champions are icons only.
	expect(mvp.textContent).not.toMatch(/in map/);
	// The total KDA is one ratio, (9 + 14) / 2, with the K/D/A in its tooltip (#1729).
	const kda = within(mvp).getByText("11.5");
	expect(kda.closest("[data-tooltip]")?.getAttribute("data-tooltip")).toBe(
		"9/2/14",
	);
	expect(within(mvp).getByText("Total KDA")).toBeTruthy();
	expect(mvp.textContent).not.toContain("9/2/14");
});

test("the recap gives each map's winner with its logo, the running score and the key moment", async () => {
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={vi.fn()}
			teams={["forge", "shoal"]}
		/>,
	);
	const recap = screen.getByRole("table", { name: "Series recap" });
	const rows = within(recap).getAllByRole("row").slice(1);
	expect(rows).toHaveLength(3);
	const [first, second] = rows as [HTMLElement, HTMLElement];
	expect(within(first).getByText("Forge")).toBeTruthy();
	expect(first.querySelector("[data-crest] img")?.getAttribute("src")).toBe(
		logos.forge,
	);
	expect(second.querySelector("[data-crest] svg")).toBeTruthy();
	expect(first.textContent).toContain("1 – 0");
	expect(second.textContent).toContain("1 – 1");
	// Minute 21 is the one being played: it starts at 20:00 (#1025).
	expect(first.textContent).toContain("20:05");
	expect(first.textContent).toContain("Baron for Forge");
	expect(second.textContent).toContain("Baron for Shoal");
	expect(
		within(first).getByRole("button", { name: "View map 1" }),
	).toBeTruthy();
});

// #1016: «View» is a real outlined button in its own column, one per map.
test("each map of the recap has its own outlined View button in the last column", async () => {
	const onOpen = vi.fn();
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={onOpen}
			teams={["forge", "shoal"]}
		/>,
	);
	const recap = screen.getByRole("table", { name: "Series recap" });
	const [header, ...rows] = within(recap).getAllByRole("row");
	expect(header?.lastElementChild?.textContent).toBe("Open map");
	rows.forEach((row, i) => {
		const last = row.lastElementChild as HTMLElement;
		const button = within(last).getByRole("button", {
			name: `View map ${i + 1}`,
		});
		expect(button.dataset.variant).toBe("secondary");
		// Nothing else shares its column.
		expect(last.textContent).toBe("View");
	});
	fireEvent.click(within(recap).getByRole("button", { name: "View map 2" }));
	expect(onOpen).toHaveBeenCalledWith(2);
});

test("each row of the differences by role mirrors the two players of that role, with photo, champion and mean rating", async () => {
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={vi.fn()}
			teams={["forge", "shoal"]}
		/>,
	);
	const table = screen.getByRole("table", { name: "Differences by role" });
	const rows = within(table).getAllByRole("row").slice(1);
	expect(rows).toHaveLength(5);
	rows.forEach((row, i) => {
		const role = roles[i] as string;
		expect(within(row).getByText(handles[`f-${role}`] as string)).toBeTruthy();
		expect(within(row).getByText(handles[`s-${role}`] as string)).toBeTruthy();
		expect(row.textContent).not.toMatch(/\b(Forge|Shoal)\b(?!\w)/);
	});
	const mid = rows[2] as HTMLElement;
	expect(within(mid).getByRole("img", { name: "Ahri" })).toBeTruthy();
	expect(within(mid).getByRole("img", { name: "Zed" })).toBeTruthy();
	// The photo, or the silhouette when there is none.
	expect(
		within(mid).getByRole("img", { name: "Portrait of Forgemid" }).tagName,
	).toBe("IMG");
	expect(
		within(mid).getByRole("img", { name: "Portrait of Shoalmid" }).tagName,
	).toBe("svg");
	// Forge's mid rated 50, 90 and 50.
	expect(within(mid).getByText("63.3")).toBeTruthy();
	expect(within(mid).getByText("50")).toBeTruthy();
	expect(
		within(mid).getByText("Forgemid, 20 points above Shoalmid"),
	).toBeTruthy();
	expect(
		within(mid).getByText("Forgemid, 800 gold more than Shoalmid"),
	).toBeTruthy();
});

// #1081: the recap is as tall as its maps, so a Bo1 is one row, not one row
// stretched over the whole panel (the E2E `quick-draft-recap-fit` measures it).
test.each([1, 2, 3])(
	"the recap of %i maps takes the height of its rows, not the height of the report",
	async (count) => {
		await renderInLocale(
			<SeriesReport
				games={games.slice(0, count)}
				summary={summary}
				onOpen={vi.fn()}
				teams={["forge", "shoal"]}
			/>,
		);
		const recap = screen.getByRole("table", { name: "Series recap" });
		expect(within(recap).getAllByRole("row")).toHaveLength(count + 1);
		const panel = recap.closest("section") as HTMLElement;
		expect(panel.className).toMatch(/(^| )self-start( |$)/);
		expect(recap.className).not.toMatch(/(^| )(flex-1|h-full)( |$)/);
	},
);

// The running score follows the series' team order, not the side each team
// had in every map.
test("the recap's running score reads in the series' team order, whatever the sides", async () => {
	// Shoal, on the left, wins both maps, on red and then on blue.
	const crossed = [game(1, "shoal", "ahri"), game(2, "shoal", "lux")];
	await renderInLocale(
		<SeriesReport
			games={crossed}
			summary={summary}
			onOpen={vi.fn()}
			teams={["shoal", "forge"]}
		/>,
	);
	const rows = within(screen.getByRole("table", { name: "Series recap" }))
		.getAllByRole("row")
		.slice(1);
	expect(rows[0]?.textContent).toContain("1 – 0");
	expect(rows[1]?.textContent).toContain("2 – 0");
});

// #1088: the names of the results are read in the colour of their team's side
// (AA on the panel, tokens test T2). In a series the sides are the last map's.
test("#1088: the MVP is named in the colour of its team's side in the last map", async () => {
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={vi.fn()}
			teams={["forge", "shoal"]}
		/>,
	);
	const mvp = screen.getByRole("region", { name: "Series MVP" });
	const name = within(mvp).getByRole("heading", { name: /Forgemid/ });
	// Forge is blue in the last map.
	expect(name.getAttribute("data-side")).toBe("blue");
	expect(name.className).toMatch(/\btext-side-blue\b/);
});

test("#1088: the recap names each map's winner in its colour", async () => {
	await renderInLocale(
		<SeriesReport
			games={games}
			summary={summary}
			onOpen={vi.fn()}
			teams={["forge", "shoal"]}
		/>,
	);
	const recap = within(screen.getByRole("table", { name: "Series recap" }));
	const winners = recap
		.getAllByRole("row")
		.slice(1)
		.map((row) => {
			const name = row.querySelector("[data-winner]");
			return [name?.textContent, name?.getAttribute("data-side")];
		});
	// #1499: the side each winner really played in its map.
	expect(winners).toEqual([
		["Forge", "blue"],
		["Shoal", "blue"],
		["Forge", "blue"],
	]);
});

test("#1088: a steal names the jungler in the colour of their side", async () => {
	const base = game(1, "forge", "ahri");
	const stolen = {
		...base.disputes[0],
		kind: "dragon",
		steal: { jungler: "s-jungle", controllingSide: "blue" },
	};
	await renderInLocale(
		<GameReport
			game={{ ...base, steals: [stolen] } as GameResult}
			summary={summary}
			showWinner
		/>,
	);
	const list = screen.getByRole("list", { name: /steal/i });
	const name = within(list).getByText("Shoaljungle");
	expect(name.getAttribute("data-side")).toBe("red");
	expect(name.className).toMatch(/\btext-side-red\b/);
});

test("#2073: a key moment that breaks the nexus defence is not told as a hunt", async () => {
	const base = game(1, "forge", "ahri");
	const broken = {
		...base.disputes[0],
		kind: "kill",
		zone: "base-red",
		causes: [{ key: "nexusDefence", points: 0 }],
	};
	await renderInLocale(
		<SeriesResult
			games={[{ ...base, disputes: [broken] } as GameResult]}
			summary={summary}
			format="bo3"
			teams={["forge", "shoal"]}
		/>,
	);
	expect(screen.getByText(/Forge breaks the nexus defence/)).toBeTruthy();
	expect(screen.queryByText(/Pick-off/)).toBeNull();
});

// #1088, #1499: on the series tab the MVP and the differences colour each team
// with its side in the last map, whatever its place on the screen.
test.each(["bo3", undefined] as const)(
	"#1088: the series tab colours the MVP and the differences by the last map's sides (format %s)",
	async (format) => {
		await renderInLocale(
			<SeriesResult
				games={games.slice(0, 2)}
				summary={summary}
				format={format}
				teams={["forge", "shoal"]}
			/>,
		);
		// Forge played red in map 2.
		const mvp = within(screen.getByRole("region", { name: "Series MVP" }));
		expect(
			mvp.getByRole("heading", { name: /Forgemid/ }).getAttribute("data-side"),
		).toBe("red");
		const gaps = within(
			screen.getByRole("table", { name: "Differences by role" }),
		);
		expect(gaps.getByText("Forgemid").getAttribute("data-side")).toBe("red");
		expect(gaps.getByText("Shoalmid").getAttribute("data-side")).toBe("blue");
	},
);

// #1202 review: the summary header shows only the logos; the name stays for
// screen readers and in the logo's Caja tooltip.
test("the team summary header shows each team's logo without its name", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const table = within(screen.getByRole("table", { name: "Team summary" }));
	const heads = table.getAllByRole("columnheader");
	expect(heads.map((head) => head.textContent)).toEqual(["Forge", "Shoal"]);
	for (const [head, name] of [
		[heads[0], "Forge"],
		[heads[1], "Shoal"],
	] as const) {
		if (!head) throw new Error("missing header");
		const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
		const visible: string[] = [];
		for (let node = walker.nextNode(); node; node = walker.nextNode())
			if (node.textContent?.trim() && !node.parentElement?.closest(".sr-only"))
				visible.push(node.textContent);
		expect(visible, `${name} has no visible text`).toEqual([]);
		expect(head?.querySelector(".sr-only")?.textContent).toBe(name);
		expect(
			head?.querySelector<HTMLElement>("[data-crest]")?.dataset.tooltip,
		).toBe(name);
	}
	// The player subheaders below keep their team names.
	expect(screen.getAllByText("Forge").length).toBeGreaterThan(1);
});

// Review of #1152: each team's logo and name sit centred over its own column of
// values (jsdom has no layout; the results-fit E2E measures the centres).
test("the team summary centres each team's header and its values in their column", async () => {
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const table = within(screen.getByRole("table", { name: "Team summary" }));
	for (const head of table.getAllByRole("columnheader")) {
		expect(head.className).toMatch(/\btext-center\b/);
		expect(head.firstElementChild?.className).toMatch(/\bjustify-center\b/);
		expect(head.firstElementChild?.className).not.toMatch(/flex-row-reverse/);
	}
	const row = table.getByRole("row", { name: /Kills/ });
	for (const cell of within(row).getAllByRole("cell"))
		expect(cell.className).toMatch(/\btext-center\b/);
});

// #1202 review: «All stats» also closes on a click outside it, like Escape and
// Close, and focus returns to its button.
test("All stats closes on a click on the backdrop and gives focus back to its button", async () => {
	// Base UI gives focus back after an outside press only where `focus()`
	// reads `preventScroll`, as Chromium does; jsdom's ignores it.
	const focus = HTMLElement.prototype.focus;
	const spy = vi
		.spyOn(HTMLElement.prototype, "focus")
		.mockImplementation(function (this: HTMLElement, options) {
			void options?.preventScroll;
			focus.call(this, options);
		});
	const user = userEvent.setup();
	await renderInLocale(
		<GameReport game={tuned()} summary={summary} showWinner />,
	);
	const trigger = screen.getByRole("button", { name: "All stats" });
	await user.click(trigger);
	const dialog = await screen.findByRole("dialog", { name: "All stats" });
	expect(dialog).toBeTruthy();
	const backdrop = document.querySelector<HTMLElement>(
		"[data-slot=dialog-backdrop]",
	);
	if (!backdrop) throw new Error("missing backdrop");
	await user.click(backdrop);
	await waitFor(() =>
		expect(screen.queryByRole("dialog", { name: "All stats" })).toBeNull(),
	);
	await waitFor(() => expect(document.activeElement).toBe(trigger));
	spy.mockRestore();
});

test("#1839 I16: stats row headers include the player's role", async () => {
	await renderInLocale(
		<GameReport game={game(2, "forge", "lux")} summary={summary} showWinner />,
	);
	fireEvent.click(screen.getByRole("button", { name: "All stats" }));
	const table = await screen.findByRole("table", { name: "Map 2 stats" });
	expect(
		within(table).getByRole("rowheader", { name: /Mid .*Forgemid/ }),
	).toBeTruthy();
});
