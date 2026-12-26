import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realFreeAgents } from "@rift-legends/contracts/real-free-agents";
import { expect, test } from "vitest";
import { type CargoRow, Client } from "./client.ts";
import {
	chineseScale,
	exProScale,
	withoutOccupied,
	writeFreeAgents,
} from "./ex-pro-content.ts";
import { exProSource, peers, statsRow } from "./ex-pros.fixtures.ts";
import { leagues } from "./scope.ts";

const dir = new URL("../../packages/core/content/real/", import.meta.url);
const real = (file: string) => readFile(new URL(file, dir), "utf8");

test("the points and the median of a region come from all its second divisions", () => {
	const divisions = [
		{ league: "NACL", points: -6 },
		{ league: "LRN", points: -5 },
	];
	const scale = exProScale(
		divisions,
		{
			teams: [
				{ id: "A", league: "NACL" },
				{ id: "B", league: "LRN" },
			],
			players: [
				{ team: "A", role: "mid", level: 70 },
				{ team: "B", role: "mid", level: 60 },
			],
		},
		{ points: -4, median: 72 },
	);
	expect(scale.regionPoints.get("LCS")).toBe(-5.5);
	expect(scale.medians.get("LCS")).toBe(65);
	expect(scale.points.get("NACL")).toBe(-6);
	expect(scale.points.get("LCK")).toBe(4);
	expect([scale.regionPoints.get("LPL"), scale.medians.get("LPL")]).toEqual([
		-4, 72,
	]);
});

test("China, with no second division, gets the points that leave the last LDL 8 levels below the LPL", () => {
	const ldl = "LoL Development League";
	const stats = [...peers(2024, ldl), ...peers(2025, ldl)].flatMap(
		(career) => career.stats,
	);
	const { points, median } = chineseScale(stats, 80);
	expect(median).toBe(72);
	expect(chineseScale(stats, 81).points).toBeGreaterThan(points);
	// Only the last season counts.
	expect(
		chineseScale(
			stats.filter((row) => row.Year === "2025"),
			80,
		).points,
	).toBe(points);
});

/** A wiki with the peers of 2021 and two players without a team, one of them dead. */
function wiki(): typeof fetch {
	const source = exProSource([
		...peers(2021),
		...peers(2025, "LoL Development League"),
		{
			link: "Ace (Private Name)",
			stats: [statsRow("Ace (Private Name)", 2021, { K: "600", CS: "14000" })],
		},
		{
			link: "Late",
			stats: [statsRow("Late", 2021, { K: "600", CS: "14000" })],
		},
	]);
	return async (input) => {
		const params = new URL(String(input)).searchParams;
		const tables = params.get("tables") ?? "";
		const year = /T\.Year='(\d+)'/.exec(params.get("where") ?? "")?.[1];
		const answer = (rows: CargoRow[]) =>
			Response.json({
				cargoquery: rows
					.filter((row) => !year || row.Year === year)
					.map((title) => ({ title })),
			});
		if (!tables)
			return Response.json({
				data: {
					Ahri: { id: "Ahri", name: "Ahri" },
					Azir: { id: "Azir", name: "Azir" },
				},
			});
		if (tables.startsWith("Players="))
			return answer(
				params.get("where")?.includes("P.Deathdate IS NULL")
					? source.people.filter(({ Link }) => Link !== "Late")
					: source.people,
			);
		if (tables.includes("PlayerRedirects")) return answer(source.clubs);
		if (tables.includes("ScoreboardGames")) return answer(source.stats);
		return answer([]);
	};
}

test("R8: an empty cache writes the file, and the same cache gives the same bytes offline", async () => {
	const root = await mkdtemp(join(tmpdir(), "free-agents-"));
	try {
		await mkdir(join(root, "champions"));
		for (const file of [
			"players.json",
			"teams.json",
			"staff.json",
			"second-division-players.json",
			"second-division-teams.json",
			"second-division-staff.json",
			"second-division-points.json",
			"legends.json",
		])
			await writeFile(join(root, file), await real(file));
		await writeFile(
			join(root, "champions/champions.json"),
			JSON.stringify([{ id: "Ahri" }]),
		);
		const build = async (offline: boolean) => {
			const own = new Client({
				cacheDir: join(root, "own"),
				offline,
				fetch: wiki(),
				sleep: async () => {},
			});
			await writeFreeAgents(
				{
					own,
					careers: own.withCache(join(root, "careers")),
					legends: own.withCache(join(root, "legends")),
					dataDragon: own.withCache(root),
				},
				root,
				2026,
			);
			return readFile(join(root, "free-agents.json"), "utf8");
		};
		const online = await build(false);
		const { players } = realFreeAgents.parse(JSON.parse(online));
		expect(players).toMatchObject([
			{ handle: "Ace", lastYear: 2021, mains: ["Ahri"] },
		]);
		expect(online).not.toContain("Private");
		expect(await build(true)).toBe(online);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("whoever joins a roster or a staff leaves the file, and nobody else moves (R2)", async () => {
	const text = await real("free-agents.json");
	const [first, second] = realFreeAgents.parse(JSON.parse(text)).players;
	expect(withoutOccupied(text, [])).toBe(text);
	const left = realFreeAgents.parse(
		JSON.parse(withoutOccupied(text, [first?.id.toUpperCase() ?? ""])),
	).players;
	expect(left[0]).toEqual(second);
});

test("the published file follows R1, R2 and R8", async () => {
	const file = realFreeAgents.parse(JSON.parse(await real("free-agents.json")));
	const legends = JSON.parse(await real("legends.json")).players;
	const occupied = new Set<string>(
		[
			...legends,
			...(
				await Promise.all(
					[
						"players.json",
						"staff.json",
						"second-division-players.json",
						"second-division-staff.json",
					].map(async (name) => JSON.parse(await real(name))),
				)
			).flat(),
		].map(({ id }: { id: string }) => id.toLowerCase()),
	);
	const order = leagues.map(({ id }): string => id);
	expect(file.players.length).toBeGreaterThan(0);
	for (const [i, player] of file.players.entries()) {
		expect.soft(occupied.has(player.id.toLowerCase()), player.id).toBe(false);
		expect.soft(player.lastYear, player.id).toBeGreaterThanOrEqual(2016);
		const next = file.players[i + 1];
		if (!next) continue;
		const region = order.indexOf(player.region) - order.indexOf(next.region);
		expect.soft(region, player.id).toBeLessThanOrEqual(0);
		if (region === 0)
			expect
				.soft(player.levelToday, player.id)
				.toBeGreaterThanOrEqual(next.levelToday);
	}
});

test("the file has only sporting data and its attribution", async () => {
	const text = await real("free-agents.json");
	expect(JSON.parse(text).provenance).toMatchObject({
		source: "Leaguepedia",
		licence: "CC BY-SA 3.0",
	});
	const { players } = JSON.parse(text);
	expect(JSON.stringify(players)).not.toMatch(
		/retired|https?:|\.(?:png|jpe?g|webp)/i,
	);
});
