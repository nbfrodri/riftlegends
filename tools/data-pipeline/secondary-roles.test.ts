import { readFileSync } from "node:fs";
import { aiContent } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import type { Season } from "./career.ts";
import {
	line,
	snapshot,
	game as teamGame,
} from "./player-team-content.fixtures.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";
import { type GamesByRole, secondaryRoles } from "./secondary-roles.ts";

const season = (year: number, gamesByRole?: GamesByRole): Season => ({
	year,
	games: 80,
	internationalEvents: 0,
	titles: 0,
	internationalTitles: 0,
	...(gamesByRole ? { gamesByRole } : {}),
});
const of = (
	main: "top" | "jungle" | "mid" | "bot" | "support",
	seasons: readonly Season[],
	thisSeason: GamesByRole = {},
) => secondaryRoles({ main, seasons, thisSeason, current: 2026 });

// Plan 50, D2: 40 + round(55 × w / (w + 20)).
test.each([
	["last season weighs in full", [season(2025, { bot: 20 })], {}, 68],
	["0.85 per year further away", [season(2020, { bot: 34 })], {}, 64],
	["the season in play weighs 1", [], { bot: 20 }, 68],
	["seasons add up", [season(2025, { bot: 10 })], { bot: 10 }, 68],
])("D2 mastery: %s", (_name, seasons, thisSeason, mastery) => {
	expect(of("mid", seasons, thisSeason)).toEqual([{ role: "bot", mastery }]);
});

test("D2 needs five games in the position, counted without their weight", () => {
	expect(of("mid", [season(2025, { bot: 4 })])).toEqual([]);
	expect(of("mid", [season(2019, { bot: 5 })])).toEqual([
		{ role: "bot", mastery: 45 },
	]);
	expect(of("mid", [season(2019, { bot: 4 })], { bot: 1 })).toHaveLength(1);
});

test("D2 a season outside the career window does not count", () => {
	expect(of("mid", [season(2018, { bot: 90 })])).toEqual([]);
	expect(of("mid", [season(2026, { bot: 90 })])).toEqual([]);
});

test("D3 the main position is never secondary, even with more games elsewhere", () => {
	expect(of("support", [season(2025, { bot: 300, support: 2 })])).toEqual([
		{ role: "bot", mastery: 92 },
	]);
	expect(of("bot", [season(2025, { bot: 300 })])).toEqual([]);
});

test("D4 lists two secondary positions in position order", () => {
	expect(
		of("top", [season(2025, { mid: 30, jungle: 7 }), season(2024)]).map(
			({ role }) => role,
		),
	).toEqual(["jungle", "mid"]);
});

test("D4 only players with a secondary position carry `roles`, whatever the input order", () => {
	const source = snapshot([
		...Array.from({ length: 6 }, (_, i) => teamGame(i, [line("Starter")])),
		...Array.from({ length: 6 }, (_, i) =>
			teamGame(10 + i, [line("Starter", { role: "mid" })]),
		),
	]);
	const careers = new Map([
		["Brief", [season(2025, { support: 20 })]],
		["Reserve", [season(2025, { support: 4 })]],
		["Someone else", [season(2025, { support: 20 })]],
	]);
	const { players } = buildPlayerTeamContent([source], careers);
	expect(
		players.flatMap(({ id, roles }) => (roles ? [{ id, roles }] : [])),
	).toEqual([
		{ id: "Brief", roles: [{ role: "support", mastery: 68 }] },
		{ id: "Starter", roles: [{ role: "mid", mastery: 53 }] },
	]);
	const reversed = { ...source, games: [...source.games].reverse() };
	expect(buildPlayerTeamContent([reversed], careers).players).toEqual(players);
});

test("D4 secondary positions leave the level and attributes as they were", () => {
	const source = snapshot([]);
	const played = (roles?: GamesByRole) =>
		buildPlayerTeamContent(
			[source],
			new Map([["Brief", [season(2025, roles)]]]),
		).players.map(({ roles: _roles, ...player }) => player);
	expect(played({ support: 60 })).toEqual(played());
});

const players = aiContent.shape.players.element
	.pick({ handle: true, role: true, roles: true })
	.strip()
	.array()
	.parse(
		JSON.parse(
			readFileSync(
				new URL(
					"../../packages/core/content/real/players.json",
					import.meta.url,
				),
				"utf8",
			),
		),
	);

// D5 on the committed content (content.test.ts checks that it is what the
// snapshot produces). A data update may move them: the label names the player.
test.each([
	{ handle: "Caps", main: "mid", role: "bot", from: 60, to: 70 },
	{ handle: "Zven", main: "bot", role: "support", from: 75, to: 90 },
	{ handle: "Xiaohu", main: "mid", role: "top", from: 70, to: 85 },
	{ handle: "Ghost", main: "support", role: "bot", from: 85, to: 95 },
])(
	"D5 $handle, $main, also plays $role",
	({ handle, main, role, from, to }) => {
		const player = players.find((row) => row.handle === handle);
		expect(player?.role, handle).toBe(main);
		const mastery = player?.roles?.find((row) => row.role === role)?.mastery;
		expect(mastery, `${handle} ${role}`).toBeGreaterThanOrEqual(from);
		expect(mastery, `${handle} ${role}`).toBeLessThanOrEqual(to);
	},
);
