import { readFileSync } from "node:fs";
import { aiContent } from "@rift-legends/contracts";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { expect, it } from "vitest";
import { deriveChampionContent } from "./champion-content.ts";
import { readKit, readTooltips } from "./champion-kit-source.ts";

type Game = RealSnapshot["games"][number];
type Role = NonNullable<Game["lines"][number]["role"]>;
type Pick = [champion: string, role?: Role | undefined];

function game(
	id: number,
	blue: Pick[],
	red: Pick[],
	winner?: "blue" | "red",
	bans: (string | null)[] = [],
): Game {
	return {
		id: String(id),
		date: "2026-01-01T00:00:00Z",
		tournament: "Test",
		draftOrder: false,
		winner,
		teams: [
			{ id: "blue", side: "blue", picks: blue.map(([id]) => id), bans },
			{ id: "red", side: "red", picks: red.map(([id]) => id), bans: [] },
		],
		lines: (
			[
				["blue", blue],
				["red", red],
			] as const
		).flatMap(([team, picks]) =>
			picks.map(([champion, role]) => ({
				player: team + champion,
				team,
				champion,
				role,
			})),
		),
	};
}

const catalog = [
	{ id: "MonkeyKing", key: 62, classes: ["fighter", "tank"] },
	{ id: "Annie", key: 1, classes: ["mage"] },
	{ id: "TestChampion", key: 999, classes: ["marksman"] },
];

it("uses a kit advantage without any professional games", () => {
	const { matchups } = deriveChampionContent(
		[
			{ id: "Caitlyn", key: 51, classes: ["marksman"] },
			{ id: "Nilah", key: 895, classes: ["marksman"] },
		],
		[],
	);
	expect(matchups).toContainEqual({
		champion: "Caitlyn",
		against: "Nilah",
		role: "bot",
		value: 3,
		reasons: ["earlyVsScaling", "range"],
	});
});

it("blends team counters with cross-role samples without counting lane games twice", () => {
	const catalog = [
		{ id: "Zed", key: 238, classes: ["assassin"] },
		{ id: "KogMaw", key: 96, classes: ["marksman"] },
	];
	const results = (role: Role, games: number) =>
		deriveChampionContent(
			catalog,
			Array.from({ length: games }, (_, i) =>
				game(i, [["Zed", "mid"]], [["KogMaw", role]], "red"),
			),
		).counters.find(
			({ champion, against }) => champion === "Zed" && against === "KogMaw",
		);
	expect(results("bot", 0)).toMatchObject({
		value: 3,
		reasons: ["assassinVsCarry"],
	});
	expect(results("bot", 20)?.value).toBe(-2);
	expect(results("mid", 20)).toMatchObject({
		value: 3,
		reasons: ["assassinVsCarry"],
	});
});

it("does not recommend pairing two champions locked to the same role", () => {
	const catalog = [
		{ id: "Zed", key: 238, classes: ["assassin"] },
		{ id: "Veigar", key: 45, classes: ["mage"] },
	];
	const games = Array.from({ length: 30 }, (_, i) =>
		game(i, [["Zed", "mid"], ["Veigar"]], [], "blue"),
	);
	expect(deriveChampionContent(catalog, games).synergies).toEqual([]);
});

it("uses an explicitly curated role even when the professional sample is elsewhere", () => {
	const { champions } = deriveChampionContent(
		[{ id: "Galio", key: 3, classes: ["tank"] }],
		[game(1, [["Galio", "mid"]], [])],
	);
	expect(champions[0]?.positions.map(({ role }) => role)).toEqual([
		"mid",
		"support",
	]);
});

it("counts older presence with half the weight of the previous season", () => {
	const mids = [
		{ id: "Annie", key: 1, classes: ["mage"] },
		{ id: "Veigar", key: 45, classes: ["mage"] },
	];
	const inYear = (year: number, champion?: string) =>
		Array.from({ length: 60 }, (_, i) => ({
			...game(i, champion ? [[champion, "mid"]] : [], []),
			date: `${year}-01-01T00:00:00Z`,
		}));
	const tiers = (annieYear: number) => {
		const { champions } = deriveChampionContent(mids, [
			...inYear(2026),
			...inYear(2025, annieYear === 2025 ? "Annie" : "Veigar"),
			...inYear(2024, annieYear === 2024 ? "Annie" : "Veigar"),
		]);
		return champions.map(({ positions }) => positions[0]?.tier);
	};
	expect(tiers(2025)).toEqual(["A", "C"]);
	expect(tiers(2024)).toEqual(["C", "A"]);
});

it("R1/R5 keeps unplayed champions and records class-based estimates", () => {
	const { champions, estimated } = deriveChampionContent(catalog, []);
	expect(champions).toEqual([
		expect.objectContaining({
			id: "Annie",
			name: "Annie",
			// Without games, power is the prior of the profile (0.5 % here).
			positions: [{ role: "mid", tier: "B", power: 50 }],
		}),
		expect.objectContaining({
			id: "MonkeyKing",
			positions: [{ role: "jungle", tier: "B", power: 50 }],
		}),
		expect.objectContaining({
			id: "TestChampion",
			name: "TestChampion",
			positions: [{ role: "bot", tier: "B", power: 50 }],
			damage: "physical",
			power: "late",
			archetypes: ["carry"],
			cc: 2,
			mobility: 4,
			frontline: 2,
		}),
	]);
	expect(estimated).toContain("TestChampion");
	expect(estimated).not.toContain("MonkeyKing");
});

it("R2 includes exactly 5% of picks, counts roleless picks and weights unlabelled bans", () => {
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const games = Array.from({ length: 100 }, (_, i) =>
		game(
			i,
			i < 20
				? [["Annie", i === 0 ? "support" : i === 1 ? undefined : "mid"]]
				: [],
			i < 21 ? [["MonkeyKing", i === 0 ? "top" : "jungle"]] : [],
			undefined,
			i >= 21 && i < 43 ? ["Annie", "Annie", null] : [],
		),
	);
	const { champions } = deriveChampionContent(catalog, games);
	expect(champions.find(({ id }) => id === "Annie")?.positions).toEqual([
		{ role: "mid", tier: "B", power: 3247 },
		{ role: "support", tier: "B", power: 90 },
	]);
	expect(champions.find(({ id }) => id === "MonkeyKing")?.positions).toEqual([
		{ role: "jungle", tier: "B", power: 1746 },
	]);
});

it("R3 counts only same-role opponents and allied pairs in games with a winner", () => {
	const games = [
		game(
			1,
			[
				["Annie", "mid"],
				["TestChampion", "bot"],
			],
			[["MonkeyKing", "mid"]],
			"blue",
		),
		game(
			2,
			[["MonkeyKing", "mid"]],
			[
				["TestChampion", "bot"],
				["Annie", "mid"],
			],
			"red",
		),
		game(
			3,
			[
				["Annie", "mid"],
				["TestChampion", "bot"],
			],
			[["MonkeyKing", "mid"]],
		),
		game(
			4,
			[["Annie", "support"]],
			[
				["MonkeyKing", "mid"],
				["TestChampion", "bot"],
			],
			"red",
		),
	];
	const { champions, counters, matchups, synergies } = deriveChampionContent(
		catalog,
		games,
		{ priorGames: 2 },
	);
	expect(matchups).toEqual([
		{
			champion: "Annie",
			against: "MonkeyKing",
			role: "mid",
			value: 7,
			reasons: ["range", "lockdownVsDash"],
		},
		{
			champion: "MonkeyKing",
			against: "Annie",
			role: "mid",
			value: -7,
			reasons: ["range", "lockdownVsDash"],
		},
	]);
	expect(synergies).toEqual([
		{
			a: "Annie",
			b: "MonkeyKing",
			value: 5,
			reasons: ["wombo", "chainCc", "damageMix"],
		},
		{ a: "Annie", b: "TestChampion", value: 4, reasons: ["damageMix"] },
		{ a: "MonkeyKing", b: "TestChampion", value: 2 },
	]);
	expect(
		aiContent.safeParse({
			champions: champions.map(
				({
					cc: _cc,
					mobility: _mobility,
					frontline: _frontline,
					melee: _melee,
					...draft
				}) => draft,
			),
			matchups,
			counters,
			synergies,
			players: [],
			identities: [],
		}).success,
	).toBe(true);
	expect(
		JSON.stringify(
			deriveChampionContent([...catalog].reverse(), [...games].reverse(), {
				priorGames: 2,
			}),
		),
	).toBe(
		JSON.stringify(deriveChampionContent(catalog, games, { priorGames: 2 })),
	);
});

it("publishes the ultimate cooldown of the kit, or the estimate without data (#622)", () => {
	const fixture = (name: string): unknown =>
		JSON.parse(
			readFileSync(
				new URL(`./fixtures/communitydragon/${name}`, import.meta.url),
				"utf8",
			),
		);
	const tooltips = readTooltips(fixture("stringtable.json"));
	const ids = ["Yasuo", "Galio", "Jinx"];
	const kits = new Map(
		ids
			.filter((id) => id !== "Jinx")
			.map((id) => [
				id,
				readKit(id, fixture(`${id.toLowerCase()}.bin.json`), tooltips),
			]),
	);
	const { champions } = deriveChampionContent(
		ids.map((id, key) => ({ id, key, classes: [] })),
		[],
		{ kits },
	);
	const by = (id: string) => champions.find((champion) => champion.id === id);
	expect(by("Yasuo")?.ultCooldownTenths).toEqual([700, 500, 300]);
	expect(by("Yasuo")?.traitSources?.ultCooldownTenths).toBe("source");
	expect(by("Galio")?.ultCooldownTenths).toEqual([1800, 1600, 1400]);
	// No kit at all (Jinx): the estimate says so.
	expect(by("Jinx")?.ultCooldownTenths).toEqual([1200, 1000, 800]);
	expect(by("Jinx")?.traitSources?.ultCooldownTenths).toBe("estimated");
});

it("a champion is melee with a basic attack of Riot's range 250 or less, or by its class without a kit (#1548)", () => {
	const fixture = (name: string): unknown =>
		JSON.parse(
			readFileSync(
				new URL(`./fixtures/communitydragon/${name}`, import.meta.url),
				"utf8",
			),
		);
	const tooltips = readTooltips(fixture("stringtable.json"));
	const kits = new Map(
		["Yasuo", "Galio", "Thresh"].map((id) => [
			id,
			readKit(id, fixture(`${id.toLowerCase()}.bin.json`), tooltips),
		]),
	);
	const { champions } = deriveChampionContent(
		[
			{ id: "Yasuo", key: 1, classes: ["fighter"] },
			{ id: "Galio", key: 2, classes: ["tank"] },
			{ id: "Thresh", key: 3, classes: ["support"] },
			{ id: "Jinx", key: 4, classes: ["marksman"] },
			{ id: "Garen", key: 5, classes: ["fighter"] },
		],
		[],
		{ kits },
	);
	const by = (id: string) => champions.find((champion) => champion.id === id);
	// Yasuo's 175 and Galio's 150 in the game data; Thresh's 450.
	expect(by("Yasuo")?.melee).toBe(true);
	expect(by("Galio")?.melee).toBe(true);
	expect(by("Thresh")?.melee).toBe(false);
	// Without a kit, a marksman or a mage is ranged and the rest melee.
	expect(by("Jinx")?.melee).toBe(false);
	expect(by("Garen")?.melee).toBe(true);
});
