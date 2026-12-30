import type { ChampionCatalog, MapSnapshot } from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
	FaceToFace,
	type LanePlayer,
} from "../src/renderer/match/face-to-face";
import type { SpellTimer, UltTimer } from "../src/renderer/match/spell-timers";
import { renderInLocale } from "./render-in-locale";

const photos: Record<string, string> = {
	"b-top": "rift-asset://photos/players/b-top.png",
};
/** Whether the official stat icons are cached; off by default (Lucide fallback). */
const cache = vi.hoisted(() => ({
	stats: false,
	/** The champion catalog of the cache: with it, the ultimates' names (#1288). */
	champions: null as ChampionCatalog | null,
}));
vi.mock("../src/renderer/assets", async (original) => ({
	...(await original<typeof import("../src/renderer/assets")>()),
	usePlayerPhotos: () => (id: string) => photos[id],
	useAssetSrc: (source: string, path: string) =>
		cache.stats ? `rift-asset://${source}/${path}` : undefined,
	useOptionalAssets: () => cache.champions && { champions: cache.champions },
}));
vi.mock("../src/renderer/draft/session", async (original) => ({
	...(await original<typeof import("../src/renderer/draft/session")>()),
	useDraftContent: () => "real",
}));

afterEach(() => {
	cleanup();
	cache.stats = false;
	cache.champions = null;
});

const side = {
	gold: 0,
	kills: 0,
	towers: { top: 0, mid: 0, bot: 0 },
	nexusTowers: 0,
	nexusRespawns: [],
	inhibitors: { top: null, mid: null, bot: null },
	dragons: 0,
	soul: false,
	heralds: 0,
	grubs: 0,
	barons: 0,
	elders: 0,
	buffs: { herald: null, baron: null, elder: null },
} satisfies MapSnapshot["blue"];
const roles = ["top", "jungle", "mid", "bot", "support"];
const ids = [...roles.map((r) => `b-${r}`), ...roles.map((r) => `r-${r}`)];
const snapshot: MapSnapshot = {
	minute: 10,
	blue: side,
	red: side,
	players: ids.map((player, i) => ({
		player,
		kills: i,
		deaths: 0,
		assists: 0,
		gold: 1000 + i * 10,
		cs: 20 + i,
	})),
};
const longHandle = "Averyveryveryverylonghandlethatneverends";
const longChampion = "Needlecurrent of the endless northern sea";
const lineup = new Map<string, LanePlayer>(
	ids.map((id, i) => [
		id,
		{
			handle: i === 0 ? longHandle : `P${i}`,
			champion: `c${i}`,
			championName: i === 5 ? longChampion : `Champ ${i}`,
		},
	]),
);
/** Final vision scores, known once the game is over: 30 plus the index. */
const vision = new Map(ids.map((id, i) => [id, 30 + i]));
const render = (final?: ReadonlyMap<string, number>) =>
	renderInLocale(
		<FaceToFace
			snapshot={snapshot}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
			vision={final}
		/>,
	);

// The only table: its name depends on the locale.
const playerCells = (side: "blue" | "red") =>
	within(screen.getByRole("table"))
		.getAllByRole("row")
		.slice(2)
		.map((row) => {
			// The player is the outermost cell of the side.
			const cell = [...row.querySelectorAll(`td[data-side=${side}]`)].at(
				side === "blue" ? 0 : -1,
			);
			if (!(cell instanceof HTMLElement)) throw new Error("missing cell");
			return cell;
		});
const parts = (cell: HTMLElement) =>
	[...(cell.querySelector("[data-lane-player]")?.children ?? [])].map(
		(part) => (part as HTMLElement).dataset.part,
	);

test("the current snapshot shows each player's level and items in purchase order", async () => {
	const current: MapSnapshot = {
		...snapshot,
		players: snapshot.players.map((line) => {
			if (line.player === "b-top")
				return {
					...line,
					level: 18,
					items: ["mage", "boots", "mage", "antiHeal", "mage", "armor"],
				};
			if (line.player === "r-top") return { ...line, level: 1, items: [] };
			return line;
		}),
	};
	await renderInLocale(
		<FaceToFace
			snapshot={current}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
		/>,
	);

	const [blueTop, blueJungle] = playerCells("blue");
	const [redTop] = playerCells("red");
	if (!blueTop || !redTop || !blueJungle) throw new Error("missing player");
	const blue = within(blueTop);
	const red = within(redTop);
	const legacy = within(blueJungle);
	const inventory = within(blue.getByRole("group", { name: "Items" }));
	expect(
		inventory
			.getAllByRole("img")
			.map((item) => item.getAttribute("aria-label")),
	).toEqual(["Mage", "Boots", "Mage", "Anti-heal", "Mage", "Armor"]);
	expect(red.getByRole("group", { name: "No items" })).toBeTruthy();
	expect(legacy.queryByRole("group", { name: /items/i })).toBeNull();
	expect(legacy.getByText("P1")).toBeTruthy();
	// #1202 review (round 2): the level has its own column beside K/D/A on
	// each side, mirrored, away from the portrait.
	const table = screen.getByRole("table", { name: "Face to face" });
	const headers = within(table)
		.getAllByRole("columnheader")
		.slice(-11)
		.map((header) => header.textContent);
	expect(headers).toEqual([
		"Player",
		"Lv",
		"K/D/A",
		"CS",
		"Gold",
		"Lane",
		"Gold",
		"CS",
		"K/D/A",
		"Lv",
		"Player",
	]);
	expect(
		within(table).getAllByRole("columnheader", { name: "Champion level" }),
	).toHaveLength(2);
	const cells = (cell: HTMLElement) => [
		...(cell.closest("tr")?.querySelectorAll(":scope > th, :scope > td") ?? []),
	];
	const top = cells(blueTop);
	expect(top).toHaveLength(11);
	expect(top[1]?.textContent).toBe("18");
	expect(top[1]?.className).toMatch(/\btabular-nums\b/);
	expect(top[9]?.textContent).toBe("1");
	expect(cells(blueJungle)[1]?.textContent).toBe("");
	for (const player of [blueTop, redTop]) {
		expect(player.querySelector("[data-level]")).toBeNull();
		expect(within(player).queryByText(/^(Lv\. )?(18|1)$/)).toBeNull();
	}
	expect(table.querySelectorAll("colgroup col")).toHaveLength(11);
});

test("#1202: older logs without levels keep the face to face without the level column", async () => {
	await render();
	const table = screen.getByRole("table", { name: "Face to face" });
	expect(
		within(table).queryByRole("columnheader", { name: "Champion level" }),
	).toBeNull();
	expect(table.querySelectorAll("colgroup col")).toHaveLength(9);
});

test("#1202 review (round 2): the portrait keeps a 50 px floor at 1280x720, so the stacked spells stay 24 px", async () => {
	await render();
	const section = screen
		.getByRole("table", { name: "Face to face" })
		.closest("section");
	expect(section?.className).toContain("[--photo:clamp(50px,6.1vh,94px)]");
});

test("#1202 review: the spell track is as wide as a timer, not an icon and a timer side by side", async () => {
	await renderSpells();
	const section = screen
		.getByRole("table", { name: "Face to face" })
		.closest("section");
	expect(section?.className).toContain(
		"[--spell-track:max(var(--spell),calc(var(--clock)*2.2))]",
	);
	for (const cell of playerCells("blue"))
		expect(
			cell.querySelector<HTMLElement>("[data-part=spells]")?.className,
		).toMatch(/\bitems-center\b/);
});

test("#1202 review: the name block keeps 8 px from the spells and from the level", async () => {
	await renderSpells();
	for (const cell of [...playerCells("blue"), ...playerCells("red")])
		expect(
			cell.querySelector<HTMLElement>("[data-part=name]")?.className,
		).toMatch(/\bpx-2\b/);
});

test("#1202 review: the two spells stacked are as tall as the photo, so they read as one block", async () => {
	await renderSpells();
	const section = screen
		.getByRole("table", { name: "Face to face" })
		.closest("section");
	// Two icons and their 2 px gap make the photo's height.
	expect(section?.className).toContain("[--spell:calc((var(--photo)-2px)/2)]");
	for (const cell of playerCells("blue"))
		expect(
			cell.querySelector<HTMLElement>("[data-part=spells]")?.className,
		).toMatch(/\bgap-0\.5\b/);
});

test("#1202 review: the champion is not named again under the player; its badge and the tooltip name it", async () => {
	await render();
	for (const [index, cell] of playerCells("blue").entries()) {
		const name = cell.querySelector<HTMLElement>("[data-part=name]");
		if (!name) throw new Error("missing name");
		expect(within(name).queryByText(`Champ ${index}`)).toBeNull();
		expect(name.dataset.tooltip).toBe(`Champ ${index}`);
		expect(
			within(cell).getByRole("img", { name: `Champ ${index}` }),
		).toBeTruthy();
	}
});

test("each lane player sits in fixed tracks: photo and champion at the outer edge, name next to them", async () => {
	await render();
	const blue = playerCells("blue");
	const red = playerCells("red");
	expect(blue).toHaveLength(5);
	for (const cell of blue)
		expect(parts(cell)).toEqual(["photo", "champion", "spells", "name"]);
	for (const cell of red)
		expect(parts(cell)).toEqual(["name", "spells", "champion", "photo"]);
	// The same grid in every row: a long name cannot push the portraits.
	const grids = [...blue, ...red].map(
		(cell) => cell.querySelector("[data-lane-player]")?.className,
	);
	expect(new Set(grids.slice(0, 5)).size).toBe(1);
	expect(new Set(grids.slice(5)).size).toBe(1);
	expect(grids[0]).toMatch(/\bgrid\b/);
	expect(grids[0]).not.toMatch(/justify-center/);
	// #548: the «Player» header uses the same tracks as its rows.
	const playerHeaders = [
		...screen
			.getByRole("table", { name: "Face to face" })
			.querySelectorAll<HTMLElement>("thead th[scope=col]"),
	].filter((th) => th.textContent === "Player");
	expect(playerHeaders.map((th) => th.firstElementChild?.className)).toEqual([
		grids[0],
		grids[5],
	]);
	for (const cell of [...blue, ...red]) {
		const name = cell.querySelector<HTMLElement>("[data-part=name]");
		expect(name?.className).toMatch(/\btext-center\b/);
		expect(name?.className).toMatch(/\bmin-w-0\b/);
		for (const line of name?.children ?? [])
			expect(line.className).toMatch(/\btruncate\b/);
	}
});

test("long names are cut with an ellipsis and read in full in the Caja tooltip and the accessible text", async () => {
	await render();
	const [blueTop] = playerCells("blue");
	const [redTop] = playerCells("red");
	const name = blueTop?.querySelector<HTMLElement>("[data-part=name]");
	expect(name?.dataset.tooltipHeading).toBe(longHandle);
	expect(name?.dataset.tooltip).toBe("Champ 0");
	expect(within(blueTop as HTMLElement).getByText(longHandle)).toBeTruthy();
	expect(
		redTop?.querySelector<HTMLElement>("[data-part=name]")?.dataset.tooltip,
	).toBe(longChampion);
	expect(
		within(redTop as HTMLElement).getByRole("img", { name: longChampion }),
	).toBeTruthy();
	expect(document.querySelector("[title]")).toBeNull();
});

test("each player shows their official photo, with a named silhouette as fallback", async () => {
	await render();
	const [blueTop] = playerCells("blue");
	const [, redJungle] = playerCells("red");
	const photo = within(blueTop as HTMLElement).getByRole("img", {
		name: `Portrait of ${longHandle}`,
	});
	expect(photo.tagName).toBe("IMG");
	expect(photo.getAttribute("src")).toBe(photos["b-top"]);
	fireEvent.error(photo);
	expect(
		within(blueTop as HTMLElement).getByRole("img", {
			name: `Portrait of ${longHandle}`,
		}).tagName,
	).toBe("svg");
	expect(
		within(redJungle as HTMLElement).getByRole("img", {
			name: "Portrait of P6",
		}).tagName,
	).toBe("svg");
});

test("#502 #876: a bigger face to face, with photo and champion badge grown from one size in fixed tracks", async () => {
	await render();
	for (const cell of [...playerCells("blue"), ...playerCells("red")]) {
		const photo = cell.querySelector<HTMLElement>(
			"[data-part=photo] [role=img], [data-part=photo] [data-slot=photo]",
		);
		expect(photo?.getAttribute("class")).toMatch(/\bsize-\(--photo\)/);
		const badge = cell.querySelector<HTMLElement>("[data-part=champion]");
		expect(badge?.className).toMatch(
			/\[&_\[role=img\]\]:size-\[calc\(var\(--photo\)\*0\.44\)\]/,
		);
	}
	// Stat tracks scale with the figures and repeat in reverse across the lane.
	const table = screen.getByRole("table", { name: "Face to face" });
	const widths = [...table.querySelectorAll("colgroup col")].map(
		(col) => col.className,
	);
	expect(widths).toHaveLength(9);
	expect(widths.slice(0, 4)).toEqual(widths.slice(5).reverse());
	for (const width of widths.slice(1, 4)) {
		expect(width).toContain("var(--stat-size)");
	}
});

test("#502: K/D/A, CS and gold are tabular numbers of 15 px or more", async () => {
	await render();
	const table = screen.getByRole("table", { name: "Face to face" });
	expect(table.className).toContain("[--stat-size:clamp(15px,");
	const body = within(table).getAllByRole("row").slice(2);
	for (const row of body) {
		const stats = [...row.querySelectorAll("td")].filter(
			(cell) => !cell.querySelector("[data-lane-player]"),
		);
		expect(stats).toHaveLength(6);
		for (const cell of stats) {
			expect(cell.className).toMatch(/\btabular-nums\b/);
			expect(cell.className).toContain("text-(length:--stat-size)");
		}
	}
});

test("#502, #1088: K/D/A use the normal text colour; player names take their team's colour", async () => {
	await render();
	const body = within(screen.getByRole("table", { name: "Face to face" }))
		.getAllByRole("row")
		.slice(2);
	for (const row of body) {
		const kda = [...row.querySelectorAll("td")].filter((cell) =>
			/^\d+\/\d+\/\d+$/.test(cell.textContent ?? ""),
		);
		expect(kda).toHaveLength(2);
		for (const cell of kda) expect(cell.className).not.toMatch(/--side/);
	}
	// The side colours meet AA on the panel (tokens test T2).
	for (const side of ["blue", "red"] as const)
		for (const cell of playerCells(side)) {
			const name = cell.querySelector<HTMLElement>("[data-part=name]");
			expect(cell.getAttribute("data-side")).toBe(side);
			expect(name?.firstElementChild?.className).toMatch(/\btext-\(--side\)/);
			expect(name?.firstElementChild?.className).not.toMatch(/\btext-text\b/);
		}
});

test("#509: stat headers give the icon room above its label, with even padding on both sides", async () => {
	await render();
	const headers = [
		...screen
			.getByRole("table", { name: "Face to face" })
			.querySelectorAll<HTMLElement>("thead th[scope=col]"),
	].filter((th) => th.querySelector("svg"));
	expect(headers).toHaveLength(6);
	for (const th of headers) {
		expect(th.className).toMatch(/\bpy-1!/);
		expect(th.className).not.toMatch(/\bpy-0!/);
		const stack = th.firstElementChild as HTMLElement;
		expect(stack.className).toMatch(/\bflex-col\b/);
		expect(stack.className).toMatch(/\bgap-1\b/);
	}
	expect(new Set(headers.map((th) => th.className)).size).toBe(1);
	for (const header of headers)
		expect(header.className).toMatch(/\btext-center\b/);
	const body = within(screen.getByRole("table", { name: "Face to face" }))
		.getAllByRole("row")
		.slice(2);
	for (const row of body) {
		const stats = [...row.querySelectorAll("td")].filter(
			(cell) => !cell.querySelector("[data-lane-player]"),
		);
		for (const cell of stats)
			expect(cell.firstElementChild?.className).toMatch(/\bjustify-center\b/);
	}
});

test("#1370 review: every column header sits on the bottom of its row with the same padding, so the labels share a baseline on both sides", async () => {
	await renderInLocale(
		<FaceToFace
			snapshot={{
				...snapshot,
				players: snapshot.players.map((line) => ({ ...line, level: 6 })),
			}}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
		/>,
	);
	const headers = [
		...screen
			.getByRole("table", { name: "Face to face" })
			.querySelectorAll<HTMLElement>("thead th[scope=col]"),
	];
	// Player, Lv, K/D/A, CS, Gold on each side, and Lane.
	expect(headers).toHaveLength(11);
	for (const th of headers) {
		// Important: the panel table centres every cell (`panelTable`).
		expect(th.className).toMatch(/\balign-bottom!/);
		expect(th.className).toMatch(/\bpy-1!/);
	}
});

const officialVision = "rift-asset://cdragon/stats/vision.svg";

test("#510: once the game is over, only the jungle and support rows show the vision score with the official icon", async () => {
	cache.stats = true;
	await render(vision);
	const blue = playerCells("blue");
	const red = playerCells("red");
	const shown = (cell: HTMLElement) =>
		cell.querySelector<HTMLElement>("[data-vision]");
	for (const [row, role] of roles.entries()) {
		for (const [cells, offset] of [
			[blue, 0],
			[red, 5],
		] as const) {
			const cell = cells[row] as HTMLElement;
			const value = shown(cell);
			if (role === "jungle" || role === "support") {
				expect(value?.textContent).toBe(String(30 + offset + row));
				expect(value?.querySelector("img")?.getAttribute("src")).toBe(
					officialVision,
				);
				expect(
					within(cell).getByText(`Vision ${30 + offset + row}`).className,
				).toMatch(/\bsr-only\b/);
			} else {
				expect(value).toBeNull();
			}
		}
	}
});

test("#510: without the cache the vision score uses Lucide's eye", async () => {
	await render(vision);
	const [, jungle] = playerCells("blue");
	expect(
		jungle?.querySelector("[data-vision] svg")?.getAttribute("class"),
	).toMatch(/\blucide-eye\b/);
});

test("#510: while the game plays, the final vision score is not shown", async () => {
	await render();
	expect(document.querySelector("[data-vision]")).toBeNull();
	await userEvent.setup().hover(screen.getByText("P1"));
	expect((await screen.findByRole("tooltip")).textContent).not.toMatch(
		/Vision/,
	);
});

test("#510: every player's tooltip shows their vision score with the official icon", async () => {
	cache.stats = true;
	const user = userEvent.setup();
	await render(vision);
	const names = ["P2", "P7"].map((handle) => screen.getByText(handle));
	for (const [i, name] of names.entries()) {
		await user.hover(name);
		const tooltip = await screen.findByRole("tooltip");
		await within(tooltip).findByText(`Vision ${i === 0 ? 32 : 37}`);
		expect(tooltip.querySelector("img")?.getAttribute("src")).toBe(
			officialVision,
		);
		await user.unhover(name);
	}
});

/** #531: r-top (index 5) and b-mid (index 2) are down; seconds until they respawn. */
const down = new Map([
	["r-top", 12],
	["b-mid", 1],
]);
/** #1496: the share of each death still to wait. */
const downFraction = new Map([
	["r-top", 0.6],
	["b-mid", 0.05],
]);
const renderDown = (locale = "en-US") =>
	renderInLocale(
		<FaceToFace
			snapshot={snapshot}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
			down={down}
			downFraction={downFraction}
		/>,
		locale,
	);
/** The photo and the champion badge; the countdown stays outside, at full colour. */
const pictures = (cell: HTMLElement) => {
	const dimmed = [...cell.querySelectorAll<HTMLElement>("[data-dim]")];
	expect(
		dimmed.map((el) => el.closest("[data-part]")?.getAttribute("data-part")),
	).toEqual(
		[...(cell.querySelector("[data-lane-player]")?.children ?? [])]
			.map((part) => (part as HTMLElement).dataset.part)
			// #374: the spells keep their own state; death does not grey them.
			.filter((part) => part !== "name" && part !== "spells"),
	);
	return dimmed.map((el) => el.className);
};

test("#531: a dead player's photo and champion are greyed, with the seconds to respawn centred over the photo", async () => {
	await renderDown();
	const [, , blueMid] = playerCells("blue");
	const [redTop, redJungle] = playerCells("red");
	for (const cell of [redTop, blueMid] as HTMLElement[]) {
		expect(
			cell.querySelector("[data-lane-player]")?.hasAttribute("data-dead"),
		).toBe(true);
		for (const picture of pictures(cell))
			expect(picture).toMatch(/\bgrayscale\b/);
	}
	const countdown = redTop?.querySelector<HTMLElement>("[data-respawn]");
	expect(countdown?.textContent).toBe("12");
	expect(countdown?.getAttribute("aria-hidden")).toBe("true");
	expect(countdown?.closest("[data-dim]")).toBeNull();
	// Plain text: no badge, pill or glow behind the number.
	expect(countdown?.className).not.toMatch(/\b(bg-|rounded|shadow|ring)/);
	expect(blueMid?.querySelector("[data-respawn]")?.textContent).toBe("1");
	// The living keep their colour and show no countdown.
	const alive = redJungle as HTMLElement;
	expect(
		alive.querySelector("[data-lane-player]")?.hasAttribute("data-dead"),
	).toBe(false);
	for (const picture of pictures(alive))
		expect(picture).not.toMatch(/\bgrayscale\b/);
	expect(alive.querySelector("[data-respawn]")).toBeNull();
});

test("a dead player's champion badge turns grey but stays opaque (user request, 04-12)", async () => {
	await renderDown();
	const [redTop] = playerCells("red");
	const badge = redTop?.querySelector<HTMLElement>("[data-part=champion]");
	expect(badge?.className).toMatch(/\bgrayscale\b/);
	expect(badge?.className).not.toMatch(/\bopacity-/);
});

test("#531: on both sides the champion badge paints over the player photo", async () => {
	await renderDown();
	// Red reverses the DOM order and the photo is positioned for the countdown,
	// so without its own layer the badge would fall behind the photo.
	for (const cell of [...playerCells("blue"), ...playerCells("red")]) {
		const badge = cell.querySelector<HTMLElement>("[data-part=champion]");
		expect(badge?.className).toMatch(/\bz-10\b/);
		expect(
			cell.querySelector<HTMLElement>("[data-part=photo]")?.className,
		).not.toMatch(/\bz-/);
	}
});

test("#531: being dead changes no track, so nothing moves", async () => {
	await renderDown();
	const grids = [...playerCells("blue"), ...playerCells("red")].map(
		(cell) => cell.querySelector("[data-lane-player]")?.className,
	);
	expect(new Set(grids.slice(0, 5)).size).toBe(1);
	expect(new Set(grids.slice(5)).size).toBe(1);
	const [redTop] = playerCells("red");
	expect(parts(redTop as HTMLElement)).toEqual([
		"name",
		"spells",
		"champion",
		"photo",
	]);
	// The countdown sits below the photo, in the space reserved even when alive.
	expect(redTop?.querySelector("[data-respawn]")?.className).toMatch(
		/\babsolute\b/,
	);
});

test.each([
	["en-US", "dead, respawns in 12 seconds", "dead, respawns in 1 second"],
	[
		"es-ES",
		"muerto, reaparece en 12 segundos",
		"muerto, reaparece en 1 segundo",
	],
])(
	"#531: the %s screen reader hears the death and the respawn in words",
	async (locale, twelve, one) => {
		await renderDown(locale);
		expect(screen.getByText(twelve).className).toMatch(/\bsr-only\b/);
		expect(screen.getByText(one)).toBeTruthy();
	},
);

test("#531: greying in and out has no transition with reduced motion", async () => {
	await renderDown();
	const [redTop] = playerCells("red");
	for (const picture of pictures(redTop as HTMLElement))
		expect(picture).toMatch(/\bmotion-reduce:transition-none\b/);
});

test("#1496: a dead player's photo sweeps the share of the respawn left, under the number", async () => {
	await renderDown();
	const [, , blueMid] = playerCells("blue");
	const [redTop, redJungle] = playerCells("red");
	const sweep = (cell: HTMLElement | undefined) =>
		cell?.querySelector<HTMLElement>(
			"[data-part=photo] > [data-cooldown-fraction]",
		);
	expect(sweep(redTop)?.dataset.cooldownFraction).toBe("0.6");
	expect(sweep(blueMid)?.dataset.cooldownFraction).toBe("0.05");
	expect(sweep(redJungle)).toBeNull();
	// The number is still there and is not covered: it comes after the sweep.
	const photo = redTop?.querySelector("[data-part=photo]");
	const parts = [...(photo?.children ?? [])];
	expect(parts.indexOf(sweep(redTop) as Element)).toBeLessThan(
		parts.indexOf(photo?.querySelector("[data-respawn]") as Element),
	);
	expect(redTop?.querySelector("[data-respawn]")?.textContent).toBe("12");
});

test("#1496: a sweep is a still state, with no animation to stop", async () => {
	await renderUlts();
	const swept = document.querySelectorAll<HTMLElement>(
		"[data-cooldown-fraction]",
	);
	expect(swept.length).toBeGreaterThan(0);
	for (const el of swept)
		expect(el.className).not.toMatch(/animate|transition/);
});

test("#531: without respawn data nobody is greyed", async () => {
	await render();
	expect(document.querySelector("[data-dead]")).toBeNull();
	expect(document.querySelector("[data-respawn]")).toBeNull();
	expect(document.querySelector(".grayscale")).toBeNull();
});

/** #374: blue top's Flash is back in 4:30, blue mid's in 2:00, red support's Barrier in 0:01. */
const spells = new Map<string, readonly SpellTimer[]>(
	ids.map((id, i) => [
		id,
		[
			{
				id: "flash",
				...(i === 0 && { readyIn: 270, fraction: 0.9 }),
				...(i === 2 && { readyIn: 120, fraction: 0.4 }),
			},
			i === 9
				? { id: "barrier", readyIn: 1, fraction: 1 / 180 }
				: { id: i % 5 === 1 ? "smite" : "teleport" },
		],
	]),
);
const renderSpells = (locale = "en-US", timers = spells) =>
	renderInLocale(
		<FaceToFace
			snapshot={snapshot}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
			spells={timers}
		/>,
		locale,
	);
const spellIcons = (cell: HTMLElement) => [
	...cell.querySelectorAll<HTMLElement>("[data-part=spells] [data-spell]"),
];

test("#374: each player shows his two spells, stacked in a fixed track between the champion and the name", async () => {
	await renderSpells();
	const blue = playerCells("blue");
	const red = playerCells("red");
	for (const cell of [...blue, ...red])
		expect(spellIcons(cell)).toHaveLength(2);
	expect(
		spellIcons(blue[0] as HTMLElement).map((s) => s.dataset.spell),
	).toEqual(["flash", "teleport"]);
	expect(spellIcons(red[4] as HTMLElement).map((s) => s.dataset.spell)).toEqual(
		["flash", "barrier"],
	);
	for (const cell of blue)
		expect(parts(cell)).toEqual(["photo", "champion", "spells", "name"]);
	for (const cell of red)
		expect(parts(cell)).toEqual(["name", "spells", "champion", "photo"]);
	expect(blue[0]?.querySelector("[data-part=spells]")?.className).toMatch(
		/\bflex-col\b/,
	);
});

test("#374: a spell on cooldown is dimmed with the time left over it in m:ss, in plain text", async () => {
	await renderSpells();
	const [flash, teleport] = spellIcons(playerCells("blue")[0] as HTMLElement);
	const picture = flash?.querySelector<HTMLElement>("[data-dim]");
	expect(picture?.className).toMatch(/\bgrayscale\b/);
	// Grey but solid, like the badge of a dead player's champion (#1202 review).
	expect(picture?.className).not.toMatch(/\bopacity-/);
	expect(picture?.className).toMatch(/\bbrightness-75\b/);
	expect(picture?.className).toMatch(/\bmotion-reduce:transition-none\b/);
	const countdown = flash?.querySelector<HTMLElement>("[data-cooldown]");
	expect(countdown?.textContent).toBe("4:30");
	expect(countdown?.getAttribute("aria-hidden")).toBe("true");
	expect(countdown?.closest("[data-dim]")).toBeNull();
	// Centred over the dimmed icon, so it takes no row width (#1202 review;
	// it went beside the icon since #1086).
	expect(countdown?.className).toMatch(/\babsolute\b/);
	expect(countdown?.className).toMatch(/-translate-x-1\/2/);
	expect(countdown?.className).not.toMatch(/\b(bg-|rounded|ring)/);
	// A ready spell keeps its colour and shows no number.
	expect(teleport?.querySelector("[data-dim]")?.className).not.toMatch(
		/\bgrayscale\b/,
	);
	expect(teleport?.querySelector("[data-cooldown]")).toBeNull();
	const [, barrier] = spellIcons(playerCells("red")[4] as HTMLElement);
	expect(barrier?.querySelector("[data-cooldown]")?.textContent).toBe("0:01");
	const [blueMidFlash] = spellIcons(playerCells("blue")[2] as HTMLElement);
	expect(blueMidFlash?.querySelector("[data-cooldown]")?.textContent).toBe(
		"2:00",
	);
});

test("#374: a cooldown changes no track, so nothing moves", async () => {
	await renderSpells();
	const withCooldown = playerCells("blue").map(
		(cell) => cell.querySelector("[data-lane-player]")?.className,
	);
	cleanup();
	await render();
	const without = playerCells("blue").map(
		(cell) => cell.querySelector("[data-lane-player]")?.className,
	);
	expect(withCooldown).toEqual(without);
});

test.each([
	[
		"en-US",
		["Flash on cooldown, 4 minutes 30 seconds", "Teleport ready"],
		["Flash on cooldown, 2 minutes", "Teleport ready"],
		["Flash ready", "Barrier on cooldown, 1 second"],
		["Flash ready", "Smite ready"],
	],
	[
		"es-ES",
		["Flash en recarga, 4 minutos 30 segundos", "Teleport listo"],
		["Flash en recarga, 2 minutos", "Teleport listo"],
		["Flash listo", "Barrera en recarga, 1 segundo"],
		["Flash listo", "Aplastar listo"],
	],
])(
	"#374: the %s screen reader hears each spell and its state",
	async (locale, blueTop, blueMid, redSupport, blueJungle) => {
		await renderSpells(locale);
		const names = (cell: HTMLElement) =>
			spellIcons(cell).map((s) => s.getAttribute("aria-label"));
		expect(spellIcons(playerCells("blue")[0] as HTMLElement)[0]?.role).toBe(
			"img",
		);
		expect(names(playerCells("blue")[0] as HTMLElement)).toEqual(blueTop);
		expect(names(playerCells("blue")[2] as HTMLElement)).toEqual(blueMid);
		expect(names(playerCells("red")[4] as HTMLElement)).toEqual(redSupport);
		expect(names(playerCells("blue")[1] as HTMLElement)).toEqual(blueJungle);
	},
);

test("#374: Spanish names a ready Barrier in the feminine", async () => {
	const ready = new Map(spells);
	ready.set("r-support", [{ id: "flash" }, { id: "barrier" }]);
	await renderSpells("es-ES", ready);
	expect(
		spellIcons(playerCells("red")[4] as HTMLElement)[1]?.getAttribute(
			"aria-label",
		),
	).toBe("Barrera lista");
});

test("#374: each spell names itself in the Caja tooltip", async () => {
	const user = userEvent.setup();
	await renderSpells();
	const [flash] = spellIcons(playerCells("blue")[0] as HTMLElement);
	expect(flash?.dataset.tooltipHeading).toBe("Flash");
	await user.hover(flash as HTMLElement);
	expect((await screen.findByRole("tooltip")).textContent).toContain("Flash");
	expect(document.querySelector("[title]")).toBeNull();
});

test.each([
	["en-US", "On cooldown, back in 4:30", "Available"],
	["es-ES", "En recarga, vuelve en 4:30", "Disponible"],
])(
	"#875: the %s Caja tooltip gives the time left of a spell on cooldown, or says it is available",
	async (locale, cooling, ready) => {
		const user = userEvent.setup();
		await renderSpells(locale);
		const [flash, teleport] = spellIcons(playerCells("blue")[0] as HTMLElement);
		expect(flash?.dataset.tooltip).toBe(cooling);
		expect(teleport?.dataset.tooltip).toBe(ready);
		await user.hover(flash as HTMLElement);
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip.textContent).toContain("Flash");
		expect(tooltip.textContent).toContain(cooling);
		expect(document.querySelector("[title]")).toBeNull();
	},
);

test("#374: the official spell icon when cached, an own drawing otherwise", async () => {
	await renderSpells();
	const [flash] = spellIcons(playerCells("blue")[0] as HTMLElement);
	expect(flash?.querySelector("img")).toBeNull();
	expect(flash?.querySelector("svg")).toBeTruthy();
	cleanup();
	cache.stats = true;
	await renderSpells();
	const [cached] = spellIcons(playerCells("blue")[0] as HTMLElement);
	const img = cached?.querySelector("img");
	expect(img?.getAttribute("src")).toBe(
		"rift-asset://cdragon/spells/flash.png",
	);
	fireEvent.error(img as HTMLImageElement);
	expect(cached?.querySelector("img")).toBeNull();
	expect(cached?.querySelector("svg")).toBeTruthy();
});

test("#374: without spell data the track stays, empty", async () => {
	await render();
	for (const cell of playerCells("blue"))
		expect(spellIcons(cell)).toHaveLength(0);
});

// #876: bigger, with the same information. The real sizes are measured by the
// E2E at four window sizes; here, the tracks that scale them.
test("#876: the face to face fills its panel, and its rows share the height", async () => {
	await render();
	const table = screen.getByRole("table", { name: "Face to face" });
	expect(table.className).toMatch(/\bh-full\b/);
	const section = table.closest("section") as HTMLElement;
	expect(section.className).toMatch(/\bflex-col\b/);
	// Photo and spell sizes grow with the window, from one place; the spells
	// follow the photo (#1202 review).
	expect(section.className).toMatch(/\[--photo:clamp\(/);
	expect(section.className).toMatch(/\[--spell:calc\(\(var\(--photo\)/);
	for (const row of within(table).getAllByRole("row").slice(2))
		expect(row.className).not.toMatch(/\bh-\[/);
});

test("#876: spells are big, set apart from the champion, and their cooldown reads at 12 px or more", async () => {
	await renderSpells();
	const [blueTop] = playerCells("blue");
	const [redTop] = playerCells("red");
	for (const [cell, gap] of [
		[blueTop, /\bml-/],
		[redTop, /\bmr-/],
	] as const) {
		const track = cell?.querySelector<HTMLElement>("[data-part=spells]");
		expect(track?.className).toMatch(gap);
		for (const spell of spellIcons(cell as HTMLElement))
			expect(
				spell.querySelector("[aria-hidden=true]")?.getAttribute("class"),
			).toMatch(/size-\(--spell\)/);
	}
	const countdown = spellIcons(
		blueTop as HTMLElement,
	)[0]?.querySelector<HTMLElement>("[data-cooldown]");
	expect(countdown?.className).toMatch(/text-\[clamp\(12px,/);
});

/** #1183: blue top's ultimate is back in 1:30; everybody else's is ready. */
const ults = new Map<string, UltTimer>(
	ids.map((id, i) => [id, i === 0 ? { readyIn: 90, fraction: 0.5 } : {}]),
);
const renderUlts = (locale = "en-US", timers = ults) =>
	renderInLocale(
		<FaceToFace
			snapshot={snapshot}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
			spells={spells}
			ults={timers}
		/>,
		locale,
	);
const ultOf = (cell: HTMLElement) =>
	cell.querySelector<HTMLElement>("[data-part=photo] [data-ult]");

test("#1496: only cooling icons draw their remaining fraction", async () => {
	await renderUlts();
	const sweep = (icon: HTMLElement | null) =>
		icon?.querySelector<HTMLElement>("[data-cooldown-fraction]")?.dataset
			.cooldownFraction;
	const top = playerCells("blue")[0] as HTMLElement;
	const support = playerCells("red")[4] as HTMLElement;
	expect(spellIcons(top).map(sweep)).toEqual(["0.9", undefined]);
	expect(spellIcons(support).map(sweep)).toEqual([undefined, String(1 / 180)]);
	expect(sweep(ultOf(top))).toBe("0.5");
	expect(sweep(ultOf(support))).toBeUndefined();
});

test("#1183: each player shows the champion's ultimate on the photo, and no track changes", async () => {
	await renderSpells();
	const without = playerCells("blue").map(
		(cell) => cell.querySelector("[data-lane-player]")?.className,
	);
	cleanup();
	await renderUlts();
	for (const cell of [...playerCells("blue"), ...playerCells("red")]) {
		expect(ultOf(cell)).not.toBeNull();
		expect(spellIcons(cell)).toHaveLength(2);
	}
	expect(
		playerCells("blue").map(
			(cell) => cell.querySelector("[data-lane-player]")?.className,
		),
	).toEqual(without);
});

test("#1183: an ultimate on cooldown is greyed, with its time in m:ss in its tooltip and name", async () => {
	await renderUlts();
	const [top, jungle] = playerCells("blue");
	const slot = ultOf(top as HTMLElement);
	expect(slot?.querySelector("[data-dim]")?.className).toMatch(/\bgrayscale\b/);
	// Grey but solid, like the badge of a dead player's champion (#1202 review).
	expect(slot?.querySelector("[data-dim]")?.className).not.toMatch(
		/\bopacity-/,
	);
	expect(slot?.querySelector("[data-dim]")?.className).toMatch(
		/\bbrightness-75\b/,
	);
	expect(slot?.dataset.readyIn).toBe("1:30");
	// There is no room for a number beside it: the time is not drawn.
	expect(slot?.textContent).not.toContain("1:30");
	expect(slot?.getAttribute("aria-label")).toBe(
		"Champ 0's ultimate on cooldown, 1 minute 30 seconds",
	);
	const ready = ultOf(jungle as HTMLElement);
	expect(ready?.querySelector("[data-dim]")?.className).not.toMatch(
		/\bgrayscale\b/,
	);
	expect(ready?.dataset.readyIn).toBeUndefined();
	expect(ready?.getAttribute("aria-label")).toBe("Champ 1's ultimate ready");
});

test("#1183: it uses the cached icon of the champion, or the word Ult without it", async () => {
	cache.stats = true;
	await renderUlts();
	expect(
		ultOf(playerCells("blue")[0] as HTMLElement)
			?.querySelector("img")
			?.getAttribute("src"),
	).toBe("rift-asset://cdragon/ults/c0.png");
	cleanup();
	cache.stats = false;
	await renderUlts();
	expect(ultOf(playerCells("blue")[0] as HTMLElement)?.textContent).toContain(
		"Ult",
	);
});

test("#1183: without ultimate data no slot is drawn, and it reads in Spanish", async () => {
	await renderSpells();
	expect(document.querySelector("[data-ult]")).toBeNull();
	cleanup();
	await renderUlts("es-ES");
	expect(
		ultOf(playerCells("blue")[0] as HTMLElement)?.getAttribute("aria-label"),
	).toBe("Definitiva de Champ 0 en recarga, 1 minuto 30 segundos");
});

test("#1202 review: without its icon, the ultimate's word fits inside the badge border", async () => {
	cache.stats = false;
	await renderUlts("es-ES");
	const slot = ultOf(playerCells("blue")[0] as HTMLElement);
	expect(slot?.textContent).toContain("Ulti");
	// One border, the badge's; the word shrinks with the photo.
	expect(slot?.className).toContain("[&_[role=img]]:border-0");
	expect(slot?.className).toMatch(
		/\[&_\[role=img\]\]:text-\[length:calc\(var\(--photo\)\*0\.\d+\)\]/,
	);
});

test("#1202 review: the ultimate reads as a badge, with a full fine border", async () => {
	await renderUlts();
	for (const cell of [...playerCells("blue"), ...playerCells("red")]) {
		const slot = ultOf(cell);
		expect(slot?.className).toMatch(/(^|\s)border(\s|$)/);
		expect(slot?.className).toMatch(/\bborder-line\b/);
		expect(slot?.className).not.toMatch(
			/\bborder-[trblxy]-|\bborder-[trblxy]\b/,
		);
	}
});

test("#1202 review: the ultimate's and the champion's tooltips name the champion, then the ultimate and its state", async () => {
	await renderUlts();
	const [top, jungle] = playerCells("blue");
	for (const [cell, champion, state] of [
		[top, "Champ 0", "Ultimate: on cooldown, back\u00a0in\u00a01:30"],
		[jungle, "Champ 1", "Ultimate: available"],
	] as const) {
		const ult = ultOf(cell as HTMLElement);
		const badge = (cell as HTMLElement).querySelector<HTMLElement>(
			"[data-part=champion]",
		);
		for (const target of [ult, badge]) {
			expect(target?.dataset.tooltipHeading).toBe(champion);
			expect(target?.dataset.tooltip).toBe(state);
		}
	}
	cleanup();
	await renderUlts("es-ES");
	expect(ultOf(playerCells("blue")[1] as HTMLElement)?.dataset.tooltip).toBe(
		"Definitiva: disponible",
	);
});

test("#1288: the tooltips name the champion's own ultimate from the cache, in the UI's language", async () => {
	cache.champions = ["c0", "c1"].map((id, key) => ({
		id,
		key: key + 1,
		classes: ["mage"],
		names: { en: id, es: id },
		titles: { en: "t", es: "t" },
		...(id === "c0" && {
			ultimates: { en: "Spirit Rush", es: "Impulso espiritual" },
		}),
	}));
	await renderUlts();
	const [top, jungle] = playerCells("blue");
	const badge = (cell: HTMLElement | undefined) =>
		cell?.querySelector<HTMLElement>("[data-part=champion]");
	for (const target of [ultOf(top as HTMLElement), badge(top)])
		expect(target?.dataset.tooltip).toBe(
			"Spirit Rush: on cooldown, back\u00a0in\u00a01:30",
		);
	// A champion the cache does not name keeps the generic word.
	expect(ultOf(jungle as HTMLElement)?.dataset.tooltip).toBe(
		"Ultimate: available",
	);
	cleanup();
	await renderUlts("es-ES", new Map(ids.map((id) => [id, {}])));
	expect(ultOf(playerCells("blue")[0] as HTMLElement)?.dataset.tooltip).toBe(
		"Impulso espiritual: disponible",
	);
});

test("#1370 review: the ultimate's time left stays on one line in its tooltip (no break inside «back in m:ss»)", async () => {
	for (const [locale, state] of [
		["en-US", "Ultimate: on cooldown, back in 1:30"],
		["es-ES", "Definitiva: en recarga, vuelve en 1:30"],
	] as const) {
		await renderUlts(locale);
		const top = playerCells("blue")[0] as HTMLElement;
		for (const target of [
			ultOf(top),
			top.querySelector<HTMLElement>("[data-part=champion]"),
		])
			expect(target?.dataset.tooltip).toBe(state);
		cleanup();
	}
});

test("#1202 review: without ultimate data the champion's tooltip is just its name", async () => {
	await renderSpells();
	const badge = playerCells("blue")[0]?.querySelector<HTMLElement>(
		"[data-part=champion]",
	);
	expect(badge?.dataset.tooltip).toBe("Champ 0");
});

/** The CS cells of the ten players, blue's and red's of each row in turn. */
const csCells = () =>
	within(screen.getByRole("table"))
		.getAllByRole("row")
		.slice(2)
		.flatMap((row) => {
			const cells = [...row.querySelectorAll<HTMLElement>("td")];
			return [cells[2], cells.at(-3)];
		});
/** What the tooltip of each CS cell says; undefined without one. */
const csTooltips = () =>
	csCells().map(
		(cell) =>
			cell?.querySelector<HTMLElement>("[data-tooltip]")?.dataset.tooltip,
	);
const renderFarming = (
	jungle: { farming: { blue: number; red: number }; edge: number } | undefined,
	locale?: string,
) =>
	renderInLocale(
		<FaceToFace
			snapshot={snapshot}
			lineup={lineup}
			names={{ blue: "Forge", red: "Shoal" }}
			jungle={jungle}
		/>,
		locale,
	);
/** The jungle is the second row: its cells come after the two of the top lane. */
const BLUE_JUNGLER = 2;
const RED_JUNGLER = 3;

test.each([
	["en-US", "Farms faster: Farming 80 vs 60 (+2.5%)"],
	["es-ES", "Farmea más rápido: Farming 80 contra 60 (+2,5 %)"],
])(
	"#2247: in %s, the CS of the jungler with more Farming says why he farms faster",
	async (locale, text) => {
		await renderFarming({ farming: { blue: 80, red: 60 }, edge: 250 }, locale);
		expect(csTooltips()).toEqual(
			csCells().map((_, i) => (i === BLUE_JUNGLER ? text : undefined)),
		);
		const cell = csCells()[BLUE_JUNGLER];
		expect(cell?.textContent).toContain(text);
		await userEvent.setup().hover(within(cell as HTMLElement).getByText("21"));
		expect((await screen.findByRole("tooltip")).textContent).toBe(text);
	},
);

test("#2247: red's jungler reads his own Farming first", async () => {
	await renderFarming({ farming: { blue: 63, red: 66 }, edge: -38 });
	expect(csTooltips()[RED_JUNGLER]).toBe(
		"Farms faster: Farming 66 vs 63 (+0.4%)",
	);
	expect(csTooltips().filter(Boolean)).toHaveLength(1);
});

test("#2247: nothing with the same Farming, nor in a game that did not keep it", async () => {
	await renderFarming({ farming: { blue: 70, red: 70 }, edge: 0 });
	expect(csTooltips().some(Boolean)).toBe(false);
	cleanup();
	await renderFarming(undefined);
	expect(csTooltips().some(Boolean)).toBe(false);
});
