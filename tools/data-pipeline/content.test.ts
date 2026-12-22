import {
	copyFile,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aiContent, matchContent } from "@rift-legends/contracts";
import { isBirthDate } from "@rift-legends/contracts/age";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { beforeAll, describe, expect, test } from "vitest";
import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
} from "../../packages/contracts/draft/player-attributes.ts";
import { bandValue, playerLevel, type Role } from "./attributes.ts";
import { buildContent } from "./content.ts";
import { parseHistory } from "./history.ts";
import { parseLanePressure } from "./lane-pressure.ts";
import { groupBy } from "./normalization.ts";
import { buildPlayerTeamContent } from "./player-team-content.ts";
import { compare } from "./queries.ts";
import { leagues } from "./scope.ts";
import { seasonOf } from "./season.ts";

const dir = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);
const read = async (file: string) =>
	JSON.parse(await readFile(`${dir}${file}`, "utf8"));

test("career history improves ratings and leaves players without history unchanged", async () => {
	const snapshots = await Promise.all(
		leagues.map(async ({ id }) =>
			realSnapshotSchema.parse(await read(`${id.toLowerCase()}.json`)),
		),
	);
	const { players: baseline } = buildPlayerTeamContent(
		snapshots,
		undefined,
		undefined,
		undefined,
		undefined,
		parseLanePressure(await readFile(`${dir}lane-pressure.json`, "utf8"))
			.players,
	);
	const careers = new Set(
		parseHistory(await readFile(`${dir}history.json`, "utf8")).players.map(
			({ id }) => id,
		),
	);
	const players: (Omit<(typeof baseline)[number], "estimated"> & {
		nature: unknown;
		estimated: string[];
	})[] = await read("players.json");
	const levels = new Map(baseline.map(({ id, level }) => [id, level]));
	expect(
		players.some(
			({ id, level }) =>
				careers.has(id) && level > (levels.get(id) ?? Infinity),
		),
	).toBe(true);
	if (snapshots.every(({ season }) => season === undefined))
		expect(
			players.find(({ handle }) => handle === "Faker")?.level,
		).toBeGreaterThanOrEqual(80);
	const withoutHistory = baseline.filter(({ id }) => !careers.has(id));
	expect(withoutHistory.length).toBeGreaterThan(0);
	// Natures come after, from the whole league (plan 40), so they are left out.
	expect(
		players
			.filter(({ id }) => !careers.has(id))
			.map(
				({
					nationality: _n,
					birthDate: _b,
					nature: _nature,
					estimated,
					...player
				}) => ({
					...player,
					estimated: estimated.filter((trait) => trait !== "nature"),
				}),
			),
	).toEqual(
		withoutHistory.map(
			({ nationality: _n, birthDate: _b, ...player }) => player,
		),
	);
});

test("no real player with a career is rated above 94", async () => {
	const careers = new Set(
		parseHistory(await readFile(`${dir}history.json`, "utf8")).players.map(
			({ id }) => id,
		),
	);
	const players: {
		id: string;
		level: number;
		attributes: Record<string, number>;
	}[] = await read("players.json");
	for (const { id, level, attributes } of players.filter((p) =>
		careers.has(p.id),
	)) {
		expect(level, id).toBeLessThanOrEqual(94);
		expect(Math.max(...Object.values(attributes)), id).toBeLessThanOrEqual(95);
	}
});

describe("content from the committed snapshot", () => {
	let files: Awaited<ReturnType<typeof buildContent>>;
	beforeAll(async () => {
		files = await buildContent();
	});

	test("the committed players and teams are what the snapshot produces", async () => {
		for (const [file, body] of Object.entries(files))
			expect(body, file).toBe(await readFile(`${dir}${file}`, "utf8"));
	});

	// Plan 50, D5. A data update may move them: the label names the player.
	test.each([
		{ handle: "Caps", main: "mid", role: "bot", from: 60, to: 70 },
		{ handle: "Zven", main: "bot", role: "support", from: 75, to: 90 },
		{ handle: "Xiaohu", main: "mid", role: "top", from: 70, to: 85 },
		{ handle: "Ghost", main: "support", role: "bot", from: 85, to: 95 },
	])(
		"D5 $handle, $main, also plays $role",
		({ handle, main, role, from, to }) => {
			const player = aiContent.shape.players.element
				.pick({ handle: true, role: true, roles: true })
				.strip()
				.array()
				.parse(JSON.parse(files["players.json"]))
				.find((row) => row.handle === handle);
			expect(player?.role, handle).toBe(main);
			const mastery = player?.roles?.find((row) => row.role === role)?.mastery;
			expect(mastery, `${handle} ${role}`).toBeGreaterThanOrEqual(from);
			expect(mastery, `${handle} ${role}`).toBeLessThanOrEqual(to);
		},
	);

	test("the cached Leaguepedia nationality reaches real player content", () => {
		const players = JSON.parse(files["players.json"]);
		expect(
			players.find(({ id }: { id: string }) => id === "Faker"),
		).toHaveProperty("nationality", "KR");
	});

	test("the cached Leaguepedia birth date reaches real player content", () => {
		const players = JSON.parse(files["players.json"]);
		expect(
			players.find(({ id }: { id: string }) => id === "Faker"),
		).toHaveProperty("birthDate", "1996-05-07");
	});
});

test("most real players have a birth date, and every one is valid", async () => {
	const players: { birthDate?: string }[] = await read("players.json");
	const known = players.filter((player) => player.birthDate);
	expect(known.length / players.length).toBeGreaterThanOrEqual(0.9);
	for (const { birthDate } of known)
		expect(isBirthDate(birthDate ?? ""), birthDate).toBe(true);
});

test("older snapshots without nationality data still produce player content", async () => {
	const legacy = await mkdtemp(join(tmpdir(), "rift-legacy-content-"));
	try {
		const files = [
			...leagues.map(({ id }) => `${id.toLowerCase()}.json`),
			"history.json",
		];
		await Promise.all(
			files.map((file) => copyFile(join(dir, file), join(legacy, file))),
		);
		const content = await buildContent(legacy);
		expect(content["players.json"]).toContain('"id":"Faker"');
		expect(content["players.json"]).not.toContain('"nationality"');
		expect(content["players.json"]).not.toContain('"birthDate"');
	} finally {
		await rm(legacy, { recursive: true, force: true });
	}
});

test("each league keeps its split teams and drops one-split guests (#368)", async () => {
	const teams: { id: string; league: string }[] = await read("teams.json");
	const count = (league: string) =>
		teams.filter((team) => team.league === league).length;
	expect(count("LEC")).toBe(10);
	expect(count("LPL")).toBe(14);
	expect(teams.some((team) => team.id === "Los Ratones")).toBe(false);
	expect(teams.some((team) => team.id === "Karmine Corp Blue")).toBe(false);
});

test("real seeds follow integer ratings within each tier, breaking ties by id", async () => {
	let firstSeed = 1;
	for (const file of ["teams.json", "second-division-teams.json"]) {
		const teams: { id: string; seed: number; rating: number }[] =
			await read(file);
		for (const team of teams)
			expect(Number.isInteger(team.rating), team.id).toBe(true);
		teams.sort((a, b) => b.rating - a.rating || compare(a.id, b.id));
		expect(teams.map((team) => team.seed)).toEqual(
			teams.map((_, i) => firstSeed + i),
		);
		firstSeed += teams.length;
	}
});

test("real players and teams have the shape of the fictional content", async () => {
	const players: Record<string, unknown>[] = await read("players.json");
	const teams: { id: string; seed: number }[] = await read("teams.json");
	const draft = aiContent.shape.players.element;
	const match = matchContent.shape.players.element;
	for (const player of players) {
		const { attributes, leader, mastery, ...rest } = player;
		expect(draft.safeParse(rest).success, JSON.stringify(rest)).toBe(true);
		expect(
			match.safeParse({
				id: (rest as { id: string }).id,
				attributes,
				leader,
				mastery,
			}).success,
		).toBe(true);
	}
	for (const team of teams)
		expect(
			matchContent.shape.teams.element.safeParse(team).success,
			team.id,
		).toBe(true);
	expect(new Set(teams.map((team) => team.seed)).size).toBe(teams.length);
	for (const { id } of teams) {
		const roster = players.filter((p) => p.team === id);
		expect(new Set(roster.map((p) => p.role))).toEqual(
			new Set(["top", "jungle", "mid", "bot", "support"]),
		);
		expect(roster.filter((p) => p.leader)).toHaveLength(1);
	}
});

test("credible real attributes, levels and seeds (#280)", async () => {
	type P = {
		handle: string;
		team: string;
		role: string;
		level: number;
		placeholder?: true;
		attributes: Record<string, number>;
	};
	const players: P[] = await read("players.json");
	const teams: { id: string; name: string; league: string; seed: number }[] =
		await read("teams.json");
	// The original 2026 calibration benchmark used the full season and its roster.
	if ((await read("lck.json")).season === undefined) {
		const star = (handle: string) => {
			const found = players.find((p) => p.handle === handle && !p.placeholder);
			if (!found) throw new Error(handle);
			return found;
		};
		for (const handle of ["Faker", "Chovy", "Keria", "Ruler"]) {
			const { attributes, level } = star(handle);
			const values = Object.values(attributes);
			expect(Math.min(...values), handle).toBeGreaterThanOrEqual(55);
			expect(Math.max(...values), handle).toBeLessThanOrEqual(95);
			expect(level, handle).toBeGreaterThanOrEqual(70);
			expect(level, handle).toBeLessThanOrEqual(94);
		}
		expect(star("Chovy").level).toBeGreaterThanOrEqual(85);
		expect(
			teams.find(({ name }) => name === "Team Secret Whales")?.seed,
		).toBeGreaterThan(10);
	}
	// Nobody is near the extremes in most attributes.
	for (const { attributes, placeholder } of players) {
		if (placeholder) continue;
		const values = Object.values(attributes);
		expect(values.filter((v) => v < 45 || v > 95).length).toBeLessThan(4);
	}
	const best = (league: string) =>
		Math.min(
			...teams.filter((t) => t.league === league).map((team) => team.seed),
		);
	const topSeed = Math.min(best("LCK"), best("LPL"));
	for (const weaker of ["LCP", "LCS", "CBLOL"])
		expect(best(weaker), weaker).toBeGreaterThan(topSeed);
});

/** The level of plan 11 with the 20 attributes of plan 08, before plan 34. */
function levelWithTwenty(attributes: Record<string, number>, role: Role) {
	const focus: Record<Role, readonly string[]> = {
		top: ["lanes", "waves", "farming", "teamfight", "positioning", "composure"],
		jungle: [
			"macro",
			"objectiveControl",
			"roaming",
			"anticipation",
			"vision",
			"shotcalling",
		],
		mid: ["lanes", "mechanics", "roaming", "teamfight", "waves", "positioning"],
		bot: [
			"farming",
			"mechanics",
			"positioning",
			"teamfight",
			"aggression",
			"lanes",
		],
		support: [
			"vision",
			"roaming",
			"communication",
			"shotcalling",
			"anticipation",
			"objectiveControl",
		],
	};
	const twenty = PLAYER_ATTRIBUTES.filter(
		(key) =>
			![
				"lanePressure",
				"matchupKnowledge",
				"skirmishing",
				"workEthic",
				"teamwork",
			].includes(key),
	);
	let total = 0;
	let weights = 0;
	for (const key of twenty) {
		const weight = focus[role].includes(key) ? 3 : 1;
		total += weight * (attributes[key] ?? Number.NaN);
		weights += weight;
	}
	const center = bandValue(0.5);
	return Math.round(center + 1.25 * (total / weights - center));
}

test("the level by league moves 1 point at most with the five attributes of plan 34 (N21)", async () => {
	const players: {
		team: string;
		role: Role;
		placeholder?: true;
		attributes: Record<PlayerAttribute, number>;
	}[] = await read("players.json");
	const league = new Map(
		((await read("teams.json")) as { id: string; league: string }[]).map(
			({ id, league }) => [id, league],
		),
	);
	const summary = (levels: number[]) => {
		const sorted = [...levels].sort((a, b) => a - b);
		const at = (share: number) =>
			sorted[Math.floor(share * (sorted.length - 1))] ?? Number.NaN;
		const mean = sorted.reduce((t, v) => t + v, 0) / sorted.length;
		return [mean, at(0.1), at(0.9)];
	};
	const real = players.filter((p) => !p.placeholder);
	for (const id of leagues.map((l) => l.id)) {
		const inLeague = real.filter((p) => league.get(p.team) === id);
		expect(inLeague.length, id).toBeGreaterThan(0);
		const before = summary(
			inLeague.map((p) => levelWithTwenty(p.attributes, p.role)),
		);
		const after = summary(
			inLeague.map((p) => playerLevel(p.attributes, p.role)),
		);
		after.forEach((value, i) => {
			expect(Math.abs(value - (before[i] ?? 0)), id).toBeLessThanOrEqual(1);
		});
	}
});

test("lane pressure is measured in the leagues with timelines and estimated in LPL (N20)", async () => {
	const players: {
		team: string;
		placeholder?: true;
		estimated?: string[];
	}[] = await read("players.json");
	const league = new Map(
		((await read("teams.json")) as { id: string; league: string }[]).map(
			({ id, league }) => [id, league],
		),
	);
	for (const { id } of leagues) {
		const inLeague = players.filter(
			(p) => !p.placeholder && league.get(p.team) === id,
		);
		const share =
			inLeague.filter((p) => !p.estimated?.includes("lanePressure")).length /
			inLeague.length;
		if (id === "LPL") expect(share, id).toBe(0);
		else expect(share, id).toBeGreaterThanOrEqual(0.9);
	}
});

/** Plan 40 §3 measured the 2026 snapshot; a later season spreads differently. */
const snapshotSeason = seasonOf(
	await Promise.all(
		leagues.map(async ({ id }) =>
			realSnapshotSchema.parse(await read(`${id.toLowerCase()}.json`)),
		),
	),
);

test.runIf(snapshotSeason === 2026)(
	"real natures of 2026 are spread as in plan 40 §3, give or take 3 players (#1232)",
	async () => {
		const players: {
			nature: { primary: string; secondary?: string };
			estimated?: string[];
		}[] = await read("players.json");
		const measured = players.filter((p) => !p.estimated?.includes("nature"));
		const count = (pick: (p: (typeof players)[number]) => string | undefined) =>
			Object.fromEntries(
				Array.from(
					groupBy(measured, (p) => pick(p) ?? "none"),
					([key, group]) => [key, group.length],
				),
			);
		// Plan 40 §3, «Catálogo»: principal / secundaria.
		const plan: Record<string, [number, number]> = {
			star: [51, 20],
			weakside: [18, 5],
			aggressive: [69, 8],
			calculated: [68, 6],
			playmaker: [20, 3],
			scaling: [10, 0],
			protector: [9, 1],
			teamfighter: [66, 20],
			specialist: [28, 4],
			versatile: [22, 5],
		};
		const primary = count((p) => p.nature.primary);
		const secondary = count((p) => p.nature.secondary);
		for (const [nature, [first, second]] of Object.entries(plan)) {
			expect(
				Math.abs((primary[nature] ?? 0) - first),
				nature,
			).toBeLessThanOrEqual(3);
			expect(
				Math.abs((secondary[nature] ?? 0) - second),
				nature,
			).toBeLessThanOrEqual(3);
		}
		expect(measured.length).toBeGreaterThanOrEqual(355);
		expect(players.length - measured.length).toBeLessThanOrEqual(30);
	},
);

test("the nature timelines keep only per-player figures (P5)", async () => {
	const { players } = await read("nature-timelines.json");
	const allowed = [
		"role",
		"player",
		"games",
		"gold14Lean",
		"earlyDeathLean",
		"behindGames",
		"behindDeathLean",
	];
	for (const row of players)
		for (const key of Object.keys(row)) expect(allowed, key).toContain(key);
});

test.each(["nature-timelines.json", "lane-pressure.json"])(
	"ignores a %s of another season than the snapshot",
	async (file) => {
		const other = await mkdtemp(join(tmpdir(), "rift-other-season-"));
		const without = await mkdtemp(join(tmpdir(), "rift-no-timelines-"));
		try {
			const kept = [
				...leagues.map(({ id }) => `${id.toLowerCase()}.json`),
				"history.json",
				"nationalities.json",
				"birthdates.json",
				"lane-pressure.json",
				"nature-timelines.json",
			].filter((name) => name !== file);
			for (const target of [other, without]) {
				await mkdir(join(target, "champions"));
				await Promise.all(
					[...kept, "champions/champions.json"].map((name) =>
						copyFile(join(dir, name), join(target, name)),
					),
				);
			}
			const body = JSON.parse(await readFile(join(dir, file), "utf8"));
			body.provenance.season -= 1;
			await writeFile(join(other, file), JSON.stringify(body));
			expect((await buildContent(other))["players.json"]).toBe(
				(await buildContent(without))["players.json"],
			);
		} finally {
			await rm(other, { recursive: true, force: true });
			await rm(without, { recursive: true, force: true });
		}
	},
);
