import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { expect, it } from "vitest";
import { Client } from "./client.ts";
import { uniqueHandles } from "./second-division-players.ts";
import {
	cacheDir,
	offlineSecondDivisions,
	outputDir,
	recordSecondDivisions,
	secondFile,
} from "./snapshot.fixtures.ts";
import { secondDivisionSnapshot } from "./snapshot.ts";

const read = async (file: string) =>
	realSnapshotSchema.parse(JSON.parse(await readFile(file, "utf8")));

it("D1 writes each second division to its own file and regenerates identical bytes offline", async () => {
	const result = await recordSecondDivisions();
	const top = await readFile(join(outputDir, "lck.json"), "utf8");
	const first = await readFile(secondFile(), "utf8");
	const division = realSnapshotSchema.parse(JSON.parse(first));
	expect(division.league).toEqual({
		id: "LCK CL",
		name: "LCK Challengers League",
	});
	expect(division.provenance.licence).toBe("CC BY-SA 3.0");
	expect(result.totals.map(({ league }) => league)).toEqual(["LCK CL"]);
	// Without its published file, as a fresh checkout would regenerate it.
	await rm(join(outputDir, "second-divisions"), { recursive: true });
	expect(await offlineSecondDivisions()).toBe(first);
	// The top-league file is not touched.
	expect(await readFile(join(outputDir, "lck.json"), "utf8")).toBe(top);
});

it("D4 keeps a player who also played in the top league on his top team", async () => {
	await recordSecondDivisions();
	const top = await read(join(outputDir, "lck.json"));
	const division = await read(secondFile());
	const topPlayers = new Set(top.seasonPlayers.map(({ id }) => id));
	expect(topPlayers.size).toBeGreaterThan(0);
	expect(division.seasonPlayers.filter(({ id }) => topPlayers.has(id))).toEqual(
		[],
	);
	// The slots they leave are covered by real players of the team's current
	// roster, never by someone of the top league.
	expect(division.seasonPlayers.length).toBeGreaterThan(0);
	expect(division.seasonPlayers.every(({ noGames }) => noGames)).toBe(true);
	// Their games and rosters stay: only the season assignment changes.
	expect(division.games).toEqual(top.games);
});

it("reports vacancies in the unplayed tier without inventing players or dropping its history", async () => {
	const result = await recordSecondDivisions(true);
	const division = await read(secondFile());
	expect(division.rosters.length).toBeGreaterThan(0);
	expect(division.seasonPlayers).toEqual([]);
	expect(result.vacancies.length).toBeGreaterThan(0);
});

it("isolates provenance from the top league client", async () => {
	await recordSecondDivisions();
	const options = {
		cacheDir,
		outputDir,
		offline: true,
		scope: [
			{
				id: "LCK CL",
				name: "LCK Challengers League",
				pages: ["LCK/2026 Season/Rounds 1-2"],
			},
		],
	};
	const client = new Client(options);
	client.queries.set(
		"https://lol.fandom.com/api.php?top",
		"2026-01-01T00:00:00.000Z",
	);
	const before = await readFile(secondFile(), "utf8");
	await secondDivisionSnapshot(options, client);
	expect((await readFile(secondFile(), "utf8")) === before).toBe(true);
});

it("reserves generated handles and resolves an occupied fallback", async () => {
	await recordSecondDivisions();
	const s = await read(secondFile());
	s.seasonPlayers = ["A", "B", "C"].map((id, i) => ({
		id,
		name: i === 2 ? "B" : "A",
		team: "Alpha",
		sub: false,
	}));
	const players = uniqueHandles([s], new Set(["a"]))[0]?.seasonPlayers ?? [];
	const names = players.map((p) => p.name.toLowerCase());
	expect(new Set(["a", ...names]).size).toBe(4);
});
