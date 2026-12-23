import {
	loadRealContent,
	previousLeaders,
	previousStats,
} from "@rift-legends/core";
import { RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportHeight } from "../../../packages/ui-kit/test/layout";
import { AssetsProvider } from "../src/renderer/assets";
import { CareerSessionProvider } from "../src/renderer/careers/career-session";
import { CardStats } from "../src/renderer/database/card-stats";
import { compareSuggestions } from "../src/renderer/database/compare-suggestions";
import {
	type DatabasePlayer,
	databasePlayers,
} from "../src/renderer/database/database-filters";
import { DatabaseScreen } from "../src/renderer/database/database-screen";
import { PlayerDialog } from "../src/renderer/database/player-dialog";
import { StaffDialog } from "../src/renderer/database/staff-dialog";
import { StaffTable, staffRows } from "../src/renderer/database/staff-table";
import { StatLeaders } from "../src/renderer/database/stat-leaders";
import { StaffPosts, TeamList } from "../src/renderer/database/team-list";
import { BrowseSessionProvider } from "../src/renderer/draft/session";
import { createAppRouter } from "../src/renderer/router";
import type { CoreApi } from "../src/shared/bridge";
import { fakeAssets, testCatalog } from "./fake-assets";
import { realDatabase } from "./real-database";
import { hostCore, renderWithCore } from "./season-core";

// The real content takes a while to load on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

// A window-sized list, as in the app at 1366×768: each render of the
// virtualised table mounts about 30 rows instead of 170 (#1323).
beforeEach(() => setViewportHeight(720));

afterEach(() => {
	cleanup();
	window.history.replaceState(null, "", "/");
});

const real = loadRealContent();
const players = real.draft.players;
const teams = real.match.teams;
const ids = real.draft.champions.map((c) => c.id);

// Filters, sorting and dialogs only read the database. Keep one core session
// and reuse its real replies while each render gets a fresh query client.
const host: CoreApi = hostCore();
const opened = host.open("quick");
const replies = new Map<string, ReturnType<CoreApi["query"]>>();
const databaseCore: CoreApi = {
	...host,
	open: () => opened,
	end: async () => ({ ok: true }),
	query(request) {
		const key = JSON.stringify(request);
		const cached = replies.get(key);
		if (cached) return cached;
		const reply = host.query(request);
		replies.set(key, reply);
		return reply;
	},
};

/** Opens the database with the real content, as the app does. */
async function open(
	locale = "en-US",
	photos: Record<string, string> = {},
	withShell = false,
	api: CoreApi = databaseCore,
) {
	const assets = fakeAssets(
		{ state: "ready", version: "16.23" },
		testCatalog(ids),
	);
	assets.api.playerPhotos.mockResolvedValue(photos);
	await renderWithCore(
		<AssetsProvider api={assets.api}>
			{withShell ? (
				<RouterProvider router={createAppRouter("/base-de-datos")} />
			) : (
				<DatabaseScreen />
			)}
		</AssetsProvider>,
		api,
		locale,
		"real",
	);
	await screen.findByRole("table", {}, { timeout: 20_000 });
	return userEvent.setup();
}

it.each([
	"season.overview",
	"career.trajectory",
	"career.stats",
	"content.previousStats",
] as const)("recovers the card after %s fails", async (kind) => {
	let attempts = 0;
	await renderWithCore(
		<CardStats
			source={{ sessionId: 1, career: kind !== "content.previousStats" }}
			player={{ id: "Keine", handle: "Keine" }}
		/>,
		{
			...databaseCore,
			query: async (request) => {
				if (request.kind === kind && attempts++ === 0)
					return { ok: false, error: { code: "internal-error", params: {} } };
				if (request.kind === "season.overview")
					return { ok: true, view: { year: 2027, competitions: [] } };
				if (request.kind === "career.trajectory")
					return { ok: true, view: { stints: [] } };
				return { ok: true, view: { year: 2026, lines: [] } };
			},
		},
		"es-ES",
	);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"El núcleo falló",
	);
	await userEvent
		.setup()
		.click(screen.getByRole("button", { name: "Reintentar" }));
	expect(
		await screen.findByText("Sin datos de la temporada real"),
	).toBeTruthy();
});

it.each(["career.overview", "career.leaders"] as const)(
	"retries %s in career leaders",
	async (kind) => {
		const session = await opened;
		if (!session.ok) throw new Error(session.error.code);
		let attempts = 0;
		await renderWithCore(
			<CareerSessionProvider
				session={session.sessionId}
				date="2027-01-01"
				content="real"
			>
				<BrowseSessionProvider>
					<StatLeaders players={[]} teams={[]} onOpen={() => {}} />
				</BrowseSessionProvider>
			</CareerSessionProvider>,
			{
				...databaseCore,
				query: async (request) => {
					if (request.kind === "season.overview")
						return {
							ok: true,
							view: { year: 2027, competitions: [{ id: "LCK" }] },
						};
					if (request.kind === "career.trajectory")
						return { ok: true, view: { stints: [] } };
					if (
						request.kind === kind &&
						(request.kind === "career.overview" ||
							(request.params as { season: unknown }).season === 2027) &&
						attempts++ === 0
					)
						return { ok: false, error: { code: "internal-error", params: {} } };
					if (request.kind === "career.overview")
						return { ok: true, view: { team: "T1" } };
					if (request.kind === "career.leaders")
						return {
							ok: true,
							view: { view: "players", year: 2027, lines: [] },
						};
					return databaseCore.query(request);
				},
			},
			"en-US",
			"real",
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"The core failed",
		);
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByText(/Nobody has 8 games/)).toBeTruthy();
		expect(attempts).toBe(2);
	},
);

const status = () =>
	within(screen.getByRole("region", { name: "Players" })).getByRole("status")
		.textContent;
// Plain DOM reads: a role query per row of the whole list is slow (#1323).
const bodyRows = () =>
	Array.from(
		(
			screen.getAllByRole("rowgroup")[1] as HTMLElement
		).querySelectorAll<HTMLTableRowElement>("tr:not([aria-hidden])"),
	);
const tab = (name: string) =>
	within(screen.getByRole("radiogroup", { name: "Section" })).getByRole(
		"radio",
		{ name },
	);

it("shows its heading and a way back to the menu", async () => {
	await open("es-ES", undefined, true);
	expect(
		screen.getByRole("heading", { level: 1, name: "Base de datos" }),
	).toBeTruthy();
	expect(screen.getByRole("button", { name: "Menú principal" })).toBeTruthy();
});

it("shows a free agent without a club, league or starter status", async () => {
	const database = realDatabase();
	const [player] = databasePlayers({
		...database,
		players: database.players.slice(0, 1).map((p) => ({ ...p, team: null })),
	});
	if (!player) throw new Error("no player");
	await renderWithCore(
		<PlayerDialog
			open={{ player, trigger: null }}
			players={[player]}
			averages={database.averages}
			championNames={new Map()}
			onClose={() => {}}
		/>,
		databaseCore,
	);
	const card = within(screen.getByRole("dialog"));
	expect(card.getByText("Free agent")).toBeTruthy();
	expect(card.queryByText(/^(Starter|Sub)$/)).toBeNull();
});

it("lists every player of the real content with its columns", async () => {
	await open();
	expect(
		screen.getAllByRole("columnheader").map((header) => header.textContent),
	).toEqual([
		"Player",
		"Nationality",
		"Age",
		"Role",
		"Team",
		"League",
		"Rating",
	]);
	expect(status()).toBe(`${players.length} of ${players.length} players`);
	expect(screen.getByText("Faker").closest("td")).toBeTruthy();
});

it("filters with the side panel and sorts by a column", async () => {
	await open();
	const panel = within(screen.getByRole("complementary", { name: "Filters" }));
	fireEvent.click(panel.getByRole("button", { name: "Mid" }));
	const mids = players.filter((p) => p.role === "mid").length;
	expect(status()).toBe(`${mids} of ${players.length} players`);
	fireEvent.click(panel.getByRole("button", { name: "Top rated" }));
	const topMids = players.filter((p) => p.role === "mid" && p.level >= 80);
	expect(status()).toBe(`${topMids.length} of ${players.length} players`);
	expect(
		screen.getByRole("list", { name: "Active filters" }).textContent,
	).toContain("Role: Mid");
	fireEvent.click(panel.getByRole("button", { name: "Clear filters" }));
	expect(status()).toBe(`${players.length} of ${players.length} players`);

	const rating = screen.getByRole("columnheader", { name: "Rating" });
	const sort = within(rating).getByRole("button");
	fireEvent.click(sort);
	fireEvent.click(sort);
	const best = Math.max(...players.map((p) => p.level));
	expect(bodyRows()[0]?.cells[6]?.textContent).toMatch(new RegExp(`^${best}`));
});

it("filters by league, team and nationality", async () => {
	const user = await open();
	const panel = within(screen.getByRole("complementary", { name: "Filters" }));
	await user.click(panel.getByRole("combobox", { name: "League" }));
	await user.click(await screen.findByRole("option", { name: "LEC" }));
	const lec = new Set(teams.filter((t) => t.league === "LEC").map((t) => t.id));
	const inLec = players.filter((p) => lec.has(p.team)).length;
	expect(status()).toBe(`${inLec} of ${players.length} players`);
	await user.click(panel.getByRole("combobox", { name: "Nationality" }));
	await user.click(await screen.findByRole("option", { name: "Denmark" }));
	const danes = players.filter(
		(p) => lec.has(p.team) && p.nationality === "DK",
	).length;
	expect(status()).toBe(`${danes} of ${players.length} players`);
});

it("shows each country's flag in the nationality filter, in the list and on the button", async () => {
	const user = await open();
	const panel = within(screen.getByRole("complementary", { name: "Filters" }));
	const button = panel.getByRole("combobox", { name: "Nationality" });
	await user.click(button);
	const options = await screen.findAllByRole("option");
	const countries = new Set(players.flatMap((p) => p.nationality ?? []));
	// every country has its flag, decorative.
	expect(options).toHaveLength(countries.size + 1);
	for (const option of options.slice(1))
		expect(option.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
	// Decorative: the option is still named by the country alone.
	await user.click(await screen.findByRole("option", { name: "Denmark" }));
	expect(
		panel
			.getByRole("combobox", { name: "Nationality" })
			.querySelector('svg[aria-hidden="true"]'),
	).not.toBeNull();
});

it("opens the player card from a row and returns focus on Escape", async () => {
	const user = await open();
	const row = rowOf("Faker");
	await user.click(row);
	const card = within(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	);
	expect(card.getByRole("heading", { name: "Lane" })).toBeTruthy();
	expect(card.getByRole("region", { name: "Champion pool" })).toBeTruthy();
	expect(card.getByText("T1")).toBeTruthy();
	// #680: the scale out of 100 is evident.
	expect(card.queryByText("Attributes out of 100")).toBeNull();
	await user.keyboard("{Escape}");
	expect(
		screen.queryByRole("dialog", { name: "Player card: Faker" }),
	).toBeNull();
	expect(document.activeElement).toBe(row);
});

it("#858: the player card shows the attribute radar and compares with another player", async () => {
	const user = await open();
	await user.click(rowOf("Faker"));
	const dialog = screen.getByRole("dialog", { name: "Player card: Faker" });
	const card = within(dialog);
	expect(
		card.getByRole("list", { name: "Profile by area: Faker" }),
	).toBeTruthy();
	expect(card.queryByRole("list", { name: "Legend" })).toBeNull();
	const compare = card.getByRole("combobox", { name: "Compare with" });
	expect(compare.textContent).toContain("No one");
	await user.click(compare);
	// Before typing: suggestions in titled groups, each with team and rating.
	const teamOf = new Map(teams.map((team) => [team.id, team]));
	const all = players.map((p) => ({
		...p,
		teamName: teamOf.get(p.team)?.name ?? p.team,
		league: teamOf.get(p.team)?.league,
	})) as unknown as DatabasePlayer[];
	const faker = all.find((p) => p.handle === "Faker");
	if (!faker) throw new Error("expected Faker");
	const suggested = compareSuggestions(faker, all);
	const group = async (name: string) =>
		within(await screen.findByRole("group", { name }))
			.getAllByRole("option")
			.map((option) => {
				// What it says, without the decorative crest.
				const copy = option.cloneNode(true) as HTMLElement;
				for (const icon of copy.querySelectorAll('[aria-hidden="true"]'))
					icon.remove();
				return copy.textContent;
			});
	const line = (p: DatabasePlayer) => `${p.handle}${p.teamName} ${p.level}`;
	expect(await group("Similar level")).toEqual(suggested.similar.map(line));
	expect(await group("Rivals in their league")).toEqual(
		suggested.rivals.map(line),
	);
	expect(await group("Best in the role")).toEqual(suggested.best.map(line));
	// Typing searches every player by name.
	await user.type(
		screen.getByRole("combobox", { name: "Search player" }),
		"Chov",
	);
	expect(screen.queryByRole("group", { name: "Similar level" })).toBeNull();
	await user.click(await screen.findByRole("option", { name: /^Chovy/ }));
	const list = card.getByRole("list", {
		name: "Profile by area: Faker and Chovy",
	});
	expect(within(list).getAllByRole("listitem")).toHaveLength(5);
	expect(
		within(card.getByRole("list", { name: "Legend" }))
			.getAllByRole("listitem")
			.map((item) => item.textContent),
	).toEqual(["Faker", "Chovy"]);
	await user.click(compare);
	await user.click(await screen.findByRole("option", { name: "No one" }));
	expect(
		card.getByRole("list", { name: "Profile by area: Faker" }),
	).toBeTruthy();
});

it("#1579: the chosen compare item is framed, not filled, so its team logo keeps its colours", async () => {
	const user = await open();
	await user.click(rowOf("Faker"));
	const card = within(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	);
	const compare = card.getByRole("combobox", { name: "Compare with" });
	await user.click(compare);
	await user.type(
		screen.getByRole("combobox", { name: "Search player" }),
		"Chov",
	);
	await user.click(await screen.findByRole("option", { name: /^Chovy/ }));
	await user.click(compare);
	await user.type(
		screen.getByRole("combobox", { name: "Search player" }),
		"Chov",
	);
	const chosen = await screen.findByRole("option", { selected: true });
	expect(chosen.textContent).toContain("Chovy");
	expect(chosen.classList).toContain("data-selected:border-action");
	expect(chosen.classList).not.toContain("data-selected:bg-action");
});

it("#865: compares the player with the averages of their role", async () => {
	const user = await open();
	await user.click(rowOf("Faker"));
	const dialog = screen.getByRole("dialog", { name: "Player card: Faker" });
	const card = within(dialog);
	const compare = card.getByRole("combobox", { name: "Compare with" });
	await user.click(compare);
	const averages = within(
		await screen.findByRole("group", { name: "Role average" }),
	)
		.getAllByRole("option")
		.map((option) => option.textContent);
	expect(averages).toEqual([
		// The content has no second divisions: the region would repeat the league.
		"LCK averageTheir league",
		"World averageEvery league",
		"Starters averageTop leagues",
	]);
	await user.click(screen.getByRole("option", { name: /^LCK average/ }));
	expect(compare.textContent).toContain("LCK average");
	expect(
		within(card.getByRole("list", { name: "Legend" }))
			.getAllByRole("listitem")
			.map((item) => item.textContent),
	).toEqual(["Faker", "LCK average"]);
	expect(
		card.getByRole("list", { name: "Profile by area: Faker and LCK average" }),
	).toBeTruthy();
	// The LCK mids' mean of each attribute, marked on its bar and read after it.
	const leagueOf = new Map(teams.map((team) => [team.id, team.league]));
	const lckMids = players.filter(
		(p) => p.role === "mid" && leagueOf.get(p.team) === "LCK",
	);
	const attributes = new Map(
		real.match.players.map((p) => [p.id, p.attributes]),
	);
	const lanes = lckMids.map((p) => attributes.get(p.id)?.lanes ?? 0);
	const sum = lanes.reduce((a, b) => a + b, 0);
	// Rounded half to even, as the core does.
	const floor = Math.floor(sum / lanes.length);
	const twice = 2 * (sum - floor * lanes.length);
	const mean =
		twice > lanes.length || (twice === lanes.length && floor % 2 === 1)
			? floor + 1
			: floor;
	// One mark per attribute: twenty-five since #900.
	expect(dialog.querySelectorAll('[data-slot="average-mark"]')).toHaveLength(
		25,
	);
	expect(card.getByText("Laning").nextElementSibling?.textContent).toMatch(
		new RegExp(`LCK average: ${mean}$`),
	);
	// The world average marks the bars too; a player marks none.
	await user.click(compare);
	await user.click(
		await screen.findByRole("option", { name: /^World average/ }),
	);
	expect(card.getByText("Laning").nextElementSibling?.textContent).toMatch(
		/World average: \d+$/,
	);
	await user.click(compare);
	await user.type(
		screen.getByRole("combobox", { name: "Search player" }),
		"Chov",
	);
	await user.click(await screen.findByRole("option", { name: /^Chovy/ }));
	expect(document.querySelectorAll('[data-slot="average-mark"]')).toHaveLength(
		0,
	);
});

it("#858: Escape in the comparison list closes the list, not the card", async () => {
	const user = await open();
	await user.click(rowOf("Faker"));
	const card = within(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	);
	await user.click(card.getByRole("combobox", { name: "Compare with" }));
	await screen.findByRole("listbox");
	await user.keyboard("{Escape}");
	expect(screen.queryByRole("listbox")).toBeNull();
	expect(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	).toBeTruthy();
});

it("plan 50, U1: the player card lists the positions with their mastery", async () => {
	const { players: all, averages, teams: clubs } = realDatabase();
	const caps = databasePlayers({
		players: all,
		averages,
		teams: clubs,
	}).find((p) => p.handle === "Caps");
	if (!caps) throw new Error("no Caps");
	await renderWithCore(
		<PlayerDialog
			open={{ player: caps, trigger: null }}
			players={[caps]}
			averages={averages}
			championNames={new Map()}
			onClose={() => {}}
		/>,
		databaseCore,
	);
	const positions = within(
		screen.getByRole("dialog", { name: "Player card: Caps" }),
	).getByRole("region", { name: "Positions" });
	expect(
		within(positions)
			.getAllByRole("listitem")
			.map((item) => item.getAttribute("aria-label")),
	).toEqual(["Mid, mastery 100, main position", "ADC, mastery 64"]);
});

it("plan 50, U3: the role filter can include secondary positions and says why each player is there", async () => {
	const user = await open();
	const mids = players.filter((p) => p.role === "mid").length;
	const panel = within(screen.getByRole("complementary", { name: "Filters" }));
	await user.click(panel.getByRole("button", { name: "Mid" }));
	expect(status()).toBe(`${mids} of ${players.length} players`);
	await user.click(
		panel.getByRole("button", { name: "Include secondary positions" }),
	);
	expect(status()).toBe(`${mids + 3} of ${players.length} players`);
	await user.type(screen.getByRole("searchbox"), "Fudge");
	const note = within(rowOf("Fudge")).getByText("also Mid, mastery 69");
	expect(note).toBeTruthy();
	const chips = within(screen.getByRole("list", { name: "Active filters" }));
	expect(
		chips.getAllByRole("listitem").map((chip) => chip.textContent),
	).toEqual(["Role: Mid", "Secondary positions: mastery 60 or more"]);
	await user.click(
		chips.getByRole("button", { name: /^Remove filter Secondary/ }),
	);
	expect(screen.queryByText("Fudge")).toBeNull();
});

it("centres the Rating label over its number in the player card", async () => {
	const user = await open();
	const row = rowOf("Faker");
	await user.click(row);
	const card = within(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	);
	const label = card.getByText("Rating");
	const block = label.parentElement as HTMLElement;
	expect(block.className).toMatch(/\btext-center\b/);
	expect(block.className).not.toMatch(/\btext-right\b/);
});

it("keeps the coach line without staff and omits the empty list", async () => {
	await renderWithCore(<DatabaseScreen />, hostCore());
	await screen.findByRole("table");
	await userEvent.setup().click(tab("Teams"));
	const forge = screen.getByRole("listitem", { name: "Forge" });
	expect(within(forge).getByText(/^Coach: .+, .+ style$/)).toBeTruthy();
	expect(forge.querySelector("dl")).toBeNull();
});

it("shows every team with league, seed, coach and roster", async () => {
	const user = await open();
	await user.click(tab("Teams"));
	const list = within(screen.getByRole("list", { name: "All teams" }));
	expect(list.getAllByRole("listitem", { name: /.+/ })).toHaveLength(
		teams.length,
	);
	const t1 = within(list.getByRole("listitem", { name: "T1" }));
	const gen = within(list.getByRole("listitem", { name: "Gen.G" }));
	expect(gen.getByText("Draft style: Balanced")).toBeTruthy();
	expect(gen.queryByText(/^Coach:/)).toBeNull();
	expect(gen.getAllByRole("term")).toHaveLength(3);
	expect(gen.getByText("Head coach").nextElementSibling?.textContent).toContain(
		"Ryu",
	);
	expect(
		gen.getByText("Assistant coach").nextElementSibling?.textContent,
	).toContain("Lyn");
	expect(
		gen.getByText("Head coach").closest("dl")?.classList.contains("border-t"),
	).toBe(true);
	expect(list.queryByText("Not hired")).toBeNull();
	const seed = teams.find((t) => t.id === "T1")?.seed;
	expect(t1.getByText(`LCK, seed ${seed}`)).toBeTruthy();
	// The draft style keeps the coach icon (#1791).
	const coach = t1.getByText(/Draft style: /).closest("p") as HTMLElement;
	expect(within(coach).getByRole("img", { name: "Coach" })).toBeTruthy();
	// It lines up with the portrait column of the roster below: same inset and a
	// slot as wide as a portrait, with the icon centred in it.
	const slot = within(coach)
		.getByRole("img", { name: "Coach" })
		.closest("span");
	expect(slot?.className).toMatch(/\bw-6\b/);
	expect(slot?.className).toMatch(/\bjustify-center\b/);
	expect(coach.className).toMatch(/\bpx-1\b/);
	expect(coach.className).toMatch(/\bgap-2\b/);
	await user.click(t1.getByRole("button", { name: /Faker/ }));
	expect(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	).toBeTruthy();
});

it("U1-U4: filters staff, opens a card and compares two profiles", async () => {
	const photo = "rift-asset://photos/ryu.png";
	const user = await open("en-US", { Ryu: photo });
	await user.click(tab("Staff"));
	const table = within(screen.getByRole("region", { name: "Staff" }));
	expect(
		table.getByRole("img", { name: "Portrait of Ryu" }).getAttribute("src"),
	).toBe(photo);
	const total = real.match.staff?.length;
	expect(table.getByRole("status").textContent).toBe(
		`${total} of ${total} staff members`,
	);
	await user.click(screen.getByRole("combobox", { name: "Known role" }));
	await user.click(await screen.findByRole("option", { name: "Head coach" }));
	await user.click(screen.getByRole("combobox", { name: "League" }));
	await user.click(await screen.findByRole("option", { name: "LCK" }));
	expect(table.queryByText("Lyn")).toBeNull();
	expect(table.queryByText("Daeny")).toBeNull();
	await user.click(table.getByText("Ryu"));
	const dialog = screen.getByRole("dialog", { name: "Staff card: Ryu" });
	const card = within(dialog);
	expect(card.getAllByRole("term")).toHaveLength(25);
	expect(dialog.querySelectorAll('[data-slot="area-average"]')).toHaveLength(5);
	expect(dialog.querySelectorAll('[data-slot="level-bar"]')).toHaveLength(25);
	expect(card.getByText("Estimated attributes")).toBeTruthy();
	expect(dialog.querySelector('[data-slot="estimated-mark"]')).toBeNull();
	expect(card.getByRole("list", { name: "Profile by area: Ryu" })).toBeTruthy();
	const ryu = staffRows(realDatabase()).find((m) => m.name === "Ryu");
	for (const [post, level] of [
		["Head coach", ryu?.levels.headCoach],
		["Psychologist", ryu?.levels.psychologist],
	] as const)
		expect(
			card.getByText(post, { selector: "section p > span" }).nextElementSibling
				?.textContent,
		).toBe(String(level));
	expect(card.getByText("Current post: Head coach")).toBeTruthy();
	await user.click(card.getByRole("combobox", { name: "Compare with" }));
	await user.click(await screen.findByRole("option", { name: /Lyn/ }));
	expect(
		card.getByRole("list", { name: /Profile by area: Ryu and Lyn/ }),
	).toBeTruthy();
	await user.click(card.getByRole("combobox", { name: "Compare with" }));
	await user.click(await screen.findByRole("option", { name: "Role average" }));
	expect(dialog.querySelectorAll('[data-slot="average-mark"]')).toHaveLength(
		25,
	);
});

it("a club without staff keeps its coach's name while others have staff (#1440)", async () => {
	const db = realDatabase();
	if (!db.staff) throw new Error("Missing staff");
	const { T1: _, ...positions } = db.staff.positions;
	await renderWithCore(
		<TeamList
			teams={db.teams}
			players={databasePlayers(db)}
			members={staffRows(db).filter((member) => member.team !== "T1")}
			positions={positions}
			onOpen={() => {}}
			onStaff={() => {}}
		/>,
		databaseCore,
	);
	const t1 = within(screen.getByRole("listitem", { name: "T1" }));
	expect(t1.getByText(/^Coach: .+, .+ style$/)).toBeTruthy();
	const gen = within(screen.getByRole("listitem", { name: "Gen.G" }));
	expect(gen.queryByText(/^Coach:/)).toBeNull();
});

it("free staff has no club, league or post in any view (#1938)", async () => {
	const db = realDatabase();
	const coach = db.staff?.members.find((m) => m.team === "Disguised");
	if (!db.staff || !coach) throw new Error("Missing staff");
	const members = staffRows({
		...db,
		staff: {
			...db.staff,
			members: db.staff.members.map((m) =>
				m === coach ? { ...m, team: null } : m,
			),
		},
	});
	const free = members.find((m) => m.id === coach.id);
	if (!free) throw new Error("Missing free staff");
	expect(free).not.toHaveProperty("league");
	const { rerender } = await renderWithCore(
		<StaffTable members={[free]} onOpen={() => {}} />,
		databaseCore,
	);
	expect(screen.getByText("Free agent")).toBeTruthy();
	rerender(
		<StaffDialog
			member={free}
			members={members}
			staff={db.staff}
			trigger={null}
			onClose={() => {}}
		/>,
	);
	expect(screen.getByText("Free agent")).toBeTruthy();
	expect(screen.getByText(/Unassigned/)).toBeTruthy();
	// The club does not go on naming the coach who left.
	const team = db.teams.filter(({ id }) => id === "Disguised");
	expect(team[0]?.coach.name).toBe(coach.name);
	rerender(
		<TeamList
			teams={team}
			players={[]}
			members={members}
			positions={{ Disguised: { analysts: [], positionalCoaches: {} } }}
			onOpen={() => {}}
			onStaff={() => {}}
		/>,
	);
	expect(screen.queryByText(new RegExp(coach.name))).toBeNull();
});

it("shows who holds a post with the level of that post and opens the card (#1440)", async () => {
	const db = realDatabase();
	const members = staffRows(db);
	const team = "Gen.G";
	const teamId = db.teams.find((t) => t.name === team)?.id ?? "";
	const analyst = members.find((m) => m.name === "Ryu");
	if (!db.staff || !analyst) throw new Error("Missing staff");
	const onStaff = vi.fn();
	await renderWithCore(
		<StaffPosts
			team={teamId}
			members={members}
			positions={{
				[teamId]: { analysts: [analyst.id], positionalCoaches: {} },
			}}
			onStaff={onStaff}
		/>,
		databaseCore,
	);
	const post = (label: string) =>
		screen.getByText(label, { selector: "dt" }).nextElementSibling;
	expect(post("Head coach")?.textContent).toBe("Not hired");
	expect(post("Analyst 1")?.textContent).toBe(`Ryu ${analyst.levels.analyst}`);
	await userEvent.setup().click(screen.getByRole("button", { name: /Ryu/ }));
	expect(onStaff.mock.calls[0]?.[0]).toBe(analyst);
});

it("marks an estimated role and languages in the table and the card (#1440)", async () => {
	const db = realDatabase();
	const members = staffRows(db);
	const guessed = members.find((m) => m.estimated?.includes("role"));
	const known = members.find((m) => !m.estimated?.includes("role"));
	if (!db.staff || !guessed || !known) throw new Error("Missing staff");
	const { rerender } = await renderWithCore(
		<StaffTable members={[guessed, known]} onOpen={() => {}} />,
		databaseCore,
	);
	const row = (name: string) =>
		screen.getByText(name).closest('[role="row"], tr') as HTMLElement;
	expect(within(row(guessed.name)).getByText("(estimated)")).toBeTruthy();
	expect(within(row(known.name)).queryByText("(estimated)")).toBeNull();
	const card = (estimated: typeof guessed.estimated) => (
		<StaffDialog
			member={{ ...guessed, estimated }}
			members={members}
			staff={db.staff as NonNullable<typeof db.staff>}
			trigger={null}
			onClose={() => {}}
		/>
	);
	rerender(card(["role", "languages"]));
	expect(screen.getAllByText("(estimated)")).toHaveLength(2);
	rerender(card([]));
	expect(screen.queryByText("(estimated)")).toBeNull();
});

it("U3-U4: mixed estimates and post weights are accessible in Spanish", async () => {
	const db = realDatabase();
	const members = staffRows(db);
	const first = members[0];
	if (!db.staff || !first) throw new Error("Missing staff");
	await renderWithCore(
		<StaffDialog
			member={{
				...first,
				knownRole: { role: "positionalCoach", position: "mid" },
				estimated: first.estimated?.filter((k) => k !== "analysis"),
			}}
			members={members}
			staff={db.staff}
			trigger={null}
			onClose={() => {}}
		/>,
		databaseCore,
		"es-ES",
	);
	expect(screen.getByText(/Coach de posición \(/)).toBeTruthy();
	expect(screen.getByText(/Puesto actual/)).toBeTruthy();
	expect(screen.queryByText("Atributos estimados")).toBeNull();
	expect(
		document.querySelectorAll('[data-slot="estimated-mark"]'),
	).toHaveLength(24);
	expect(
		screen
			.getByText("Psicólogo")
			.parentElement?.getAttribute("aria-description"),
	).toContain("Peso 2");
	const analysis = screen.getByText("Análisis");
	expect(analysis.getAttribute("data-tooltip")).toContain("Analista");
	expect(analysis.getAttribute("aria-description")).toBe(
		analysis.getAttribute("data-tooltip"),
	);
});

it("shows the official photos in the rows and the card, a silhouette without one", async () => {
	const photo = "rift-asset://photos/faker.png";
	const user = await open("en-US", { Faker: photo });
	const row = rowOf("Faker");
	expect(
		within(row)
			.getByRole("img", { name: "Portrait of Faker" })
			.getAttribute("src"),
	).toBe(photo);
	const other = rowOf("Chovy");
	expect(
		within(other).getByRole("img", { name: "Portrait of Chovy" }).tagName,
	).toBe("svg");
	await user.click(row);
	const card = within(
		screen.getByRole("dialog", { name: "Player card: Faker" }),
	);
	expect(
		card.getByRole("img", { name: "Portrait of Faker" }).getAttribute("src"),
	).toBe(photo);
});

const born = players.find((p) => p.birthDate);
const unknown = players.find((p) => !p.birthDate);
const rowOf = (handle: string) =>
	within(screen.getByRole("table"))
		.getAllByText(handle, { selector: "td, td *" })[0]
		?.closest("tr") as HTMLElement;

it("shows each age on the game date and a dash with a hint when unknown", async () => {
	// The player without a birth date is far down the list.
	setViewportHeight(4000);
	await open();
	// The game date is 18 Jun 2027 (the date the sidebar shows).
	expect(within(rowOf("Faker")).getAllByRole("cell")[2]?.textContent).toBe(
		"31",
	);
	if (!unknown) throw new Error("expected a player without a birth date");
	const cell = within(rowOf(unknown.handle)).getAllByRole("cell")[2];
	expect(cell?.textContent).toBe("—");
	expect(
		within(cell as HTMLElement).getByRole("img", { name: "Age unknown" }),
	).toBeTruthy();
});

it("sorts the list by age, with unknown ages after the oldest", async () => {
	const user = await open();
	const header = screen.getByRole("columnheader", { name: "Age" });
	await user.click(within(header).getByRole("button"));
	const ages = bodyRows().map((row) => row.cells[2]?.textContent);
	const known = ages.filter((age) => age !== "—").map(Number);
	expect(known).toEqual([...known].sort((a, b) => a - b));
	expect(ages[0]).not.toBe("—");
	await user.click(within(header).getByRole("button"));
	const first = bodyRows()[0]?.cells[2];
	expect(first?.textContent).toBe("—");
});

it("shows the age in the player card, in Spanish too", async () => {
	const user = await open("es-ES");
	expect(born).toBeTruthy();
	await user.click(rowOf("Faker"));
	const card = within(
		screen.getByRole("dialog", { name: "Ficha de jugador: Faker" }),
	);
	expect(card.getByText("31 años")).toBeTruthy();
});

// Every column declares its width, so the space left over is spread over
// all of them instead of pushing League and Rating to the far right.
it("gives every column a width so the spacing between columns is even", async () => {
	const user = await open();
	const widths = () =>
		Array.from(document.querySelectorAll("colgroup col")).map(
			(col) => (col as HTMLElement).style.width,
		);
	expect(widths().length).toBeGreaterThan(0);
	expect(widths().every(Boolean)).toBe(true);
	await user.click(tab("Staff"));
	expect(widths().length).toBeGreaterThan(0);
	expect(widths().every(Boolean)).toBe(true);
});

describe("pro stats outside a career (plan 42, E7 and E9)", () => {
	const faker = previousStats(real.previousSeason, ["Faker"]).lines[0];
	const kda = new Intl.NumberFormat("en-US", {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	});

	it("U1: the card's Stats view shows the real season's figures, the only season offered", async () => {
		const user = await open();
		await user.click(rowOf("Faker"));
		const dialog = screen.getByRole("dialog", { name: "Player card: Faker" });
		const card = within(dialog);
		await user.click(
			within(card.getByRole("radiogroup", { name: "Card view" })).getByText(
				"Stats",
			),
		);
		const season = await card.findByRole("combobox", { name: "Season" });
		expect(season.textContent).toContain(
			`Real season ${real.previousSeason.year}`,
		);
		await user.click(season);
		expect(screen.getAllByRole("option")).toHaveLength(1);
		await user.keyboard("{Escape}");
		const value = faker?.stats.kda.value ?? 0;
		const term = card.getByText("KDA", { selector: "dt, dt *" }).closest("dt");
		expect(term?.nextElementSibling?.textContent).toContain(
			kda.format(value / 10),
		);
		expect(card.getByRole("list", { name: "Percentiles: Faker" })).toBeTruthy();
		// The attributes are back with their tab.
		await user.click(
			within(card.getByRole("radiogroup", { name: "Card view" })).getByText(
				"Attributes",
			),
		);
		expect(card.getByRole("region", { name: "Champion pool" })).toBeTruthy();
	});

	it("opens Keine on the LCP Mid line even with more games in CBLOL", async () => {
		const user = await open();
		await user.click(tab("Leaders"));
		await user.click(await screen.findByRole("combobox", { name: "League" }));
		await user.click(await screen.findByRole("option", { name: "LCP" }));
		const search = await screen.findByPlaceholderText("Player or team");
		await user.type(search, "Keine");
		await user.click(await screen.findByText("Keine"));
		const card = within(
			await screen.findByRole("dialog", { name: "Player card: Keine" }),
		);
		expect(await card.findByText(/^15 games,/)).toBeTruthy();
		expect(
			card.getByRole("radio", { name: "LCP, Mid", checked: true }),
		).toBeTruthy();
	});

	it.each(["content.previousStats", "content.previousLeaders"] as const)(
		"retries %s only on request",
		async (kind) => {
			let failures = 0;
			const user = await open("en-US", {}, false, {
				...databaseCore,
				query: async (request) => {
					if (request.kind === kind && failures++ === 0)
						return { ok: false, error: { code: "internal-error", params: {} } };
					return databaseCore.query(request);
				},
			});
			await user.click(tab("Leaders"));
			expect((await screen.findByRole("alert")).textContent).toContain(
				"The core failed",
			);
			expect(failures).toBe(1);
			await user.click(screen.getByRole("button", { name: "Retry" }));
			expect(
				await screen.findByRole("table", { name: "Stat leaders" }),
			).toBeTruthy();
			expect(failures).toBe(2);
		},
	);

	it("U7: Leaders lists the real season's players of a league; a row opens the card on its stats", async () => {
		const user = await open();
		await user.click(tab("Leaders"));
		const table = await screen.findByRole("table", { name: "Stat leaders" });
		const lck = previousLeaders(real.previousSeason, {
			league: "LCK",
			view: "players",
		});
		expect(
			within(screen.getByRole("region", { name: "Leaders" })).getByRole(
				"status",
			).textContent,
		).toBe(
			`${lck.lines.length} of ${lck.lines.length} players with 8 games or more`,
		);
		const row = within(table)
			.getAllByText("Faker", { selector: "td, td *" })[0]
			?.closest("tr") as HTMLElement;
		await user.click(row);
		const card = within(
			screen.getByRole("dialog", { name: "Player card: Faker" }),
		);
		expect(card.getByRole("combobox", { name: "Season" })).toBeTruthy();
	});
});
