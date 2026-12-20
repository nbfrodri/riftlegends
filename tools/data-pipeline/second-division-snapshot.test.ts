import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { expect, it } from "vitest";
import {
	offlineSecondDivisions,
	outputDir,
	recordSecondDivisions,
	secondFile,
} from "./snapshot.fixtures.ts";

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
