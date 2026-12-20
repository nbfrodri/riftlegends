import { readdirSync, readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type RealSnapshot,
	realSnapshotSchema,
} from "@rift-legends/contracts/real-snapshot";
import { beforeAll, expect, test } from "vitest";
import { leagueTeamIds } from "./league-members.ts";
import {
	leagues,
	secondDivisionDir,
	secondDivisions,
	snapshotFile,
} from "./scope.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const real = join(root, "packages/core/content/real");
const read = async (file: string) =>
	realSnapshotSchema.parse(JSON.parse(await readFile(file, "utf8")));

let top: RealSnapshot[];
let second: RealSnapshot[];
beforeAll(async () => {
	top = await Promise.all(
		leagues.map(({ id }) => read(join(real, snapshotFile(id)))),
	);
	const files = new Set(readdirSync(join(real, secondDivisionDir)));
	second = await Promise.all(
		secondDivisions
			.filter(({ id }) => files.has(snapshotFile(id)))
			.map(({ id }) => read(join(real, secondDivisionDir, snapshotFile(id)))),
	);
});

test("D1 the snapshot has the 2026 second divisions: all but the LDL, in the top season", () => {
	expect(second.map(({ league }) => league.id)).toEqual(
		secondDivisions.map(({ id }) => id).filter((id) => id !== "LDL"),
	);
	const season = top[0]?.season;
	expect(season).toBe(2026);
	for (const snapshot of second) expect(snapshot.season).toBe(season);
});

test("D3 a second division's teams are those of its latest regular split", () => {
	const cd = second.find(({ league }) => league.id === "CD");
	if (!cd) throw new Error("Missing Circuito Desafiante");
	const latest = "Circuito Desafiante/2026 Season/Split 2";
	const played = new Set(
		cd.games
			.filter((game) => game.tournament === latest)
			.flatMap((game) => game.teams.map(({ id }) => id)),
	);
	expect(played.size).toBeGreaterThan(0);
	expect([...leagueTeamIds(cd)].sort()).toEqual([...played].sort());
	for (const snapshot of second) {
		const size = leagueTeamIds(snapshot).size;
		expect(size, snapshot.league.id).toBeGreaterThanOrEqual(6);
		expect(size, snapshot.league.id).toBeLessThanOrEqual(12);
	}
});

test("D11 player and team ids are unique across top and second divisions and fit 64 characters", () => {
	const all = [
		...top.map((snapshot) => {
			const members = leagueTeamIds(snapshot);
			return {
				...snapshot,
				seasonPlayers: snapshot.seasonPlayers.filter((p) =>
					members.has(p.team),
				),
			};
		}),
		...second,
	];
	// A guest can appear in another league’s history (KCB in LEC).
	const teams = all.flatMap((snapshot) => [...leagueTeamIds(snapshot)]);
	expect(teams.length).toBe(new Set(teams).size);
	const players = all.flatMap(({ seasonPlayers }) =>
		seasonPlayers.map(({ id }) => id.toLowerCase()),
	);
	expect(players.length).toBe(new Set(players).size);
	const handles = all.flatMap(({ seasonPlayers }) =>
		seasonPlayers.map(({ name }) => name.toLowerCase()),
	);
	expect(handles.length).toBe(new Set(handles).size);
	expect(handles.filter((name) => name.length > 64)).toEqual([]);
	const ids = all.flatMap((snapshot) => [
		...snapshot.teams.map(({ id }) => id),
		...snapshot.seasonPlayers.map(({ id }) => id.toLowerCase()),
		...snapshot.rosters.flatMap(({ players, coaches }) =>
			[...players, ...coaches].map(({ id }) => id),
		),
		...snapshot.games.flatMap(({ lines }) => lines.map(({ player }) => player)),
	]);
	expect(ids.filter((id) => id.length > 64)).toEqual([]);
});

/** Sources of the app, the core and the calibration (not the pipeline). */
function sources(dir: string): string[] {
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter(
			(file) =>
				/\.(?:ts|tsx|mts)$/.test(file) && !file.includes("node_modules"),
		)
		.map((file) => join(dir, file))
		.filter((file) => statSync(file).isFile());
}

const imports = (file: string) =>
	[
		...readFileSync(file, "utf8").matchAll(
			/(?:from\s+|import\s*\(?\s*)["']([^"']+)["']/g,
		),
	].map(([, specifier]) => specifier ?? "");

test("D13 only the pipeline reads the second divisions; the calibration reads the six top leagues", () => {
	const app = [
		...sources(join(root, "packages")),
		...sources(join(root, "apps")),
	];
	expect(
		app.flatMap((file) =>
			imports(file)
				.filter((specifier) => specifier.includes(secondDivisionDir))
				.map((specifier) => `${relative(root, file)}: ${specifier}`),
		),
	).toEqual([]);
	const topFiles = leagues.map(({ id }) => snapshotFile(id)).sort();
	for (const file of [
		"packages/core/calibration/real-bank.ts",
		"packages/core/match/calibration/pro-crossings.ts",
	]) {
		const snapshots = imports(join(root, file))
			.filter((specifier) => specifier.includes("content/real/"))
			.map((specifier) => specifier.split("content/real/")[1] ?? "")
			.filter((name) => name !== "teams.json" && name.endsWith(".json"));
		expect(snapshots.sort(), file).toEqual(topFiles);
	}
});

test("D4 LEC guests retain their summer starters in LFL", () => {
	const team = "Karmine Corp Blue";
	const players = second
		.find((s) => s.league.id === "LFL")
		?.seasonPlayers.filter((p) => p.team === team)
		.map((p) => p.name);
	expect(players).toEqual(
		expect.arrayContaining(["Tao", "Yukino", "Kamiloo", "Looki", "Prime"]),
	);
});

test("D11 season teams follow the last game after merging aliases", () => {
	for (const snapshot of second) {
		const latest = new Map<string, string>();
		for (const game of [...snapshot.games].sort((a, b) =>
			a.date.localeCompare(b.date),
		))
			for (const line of game.lines) latest.set(line.player, line.team);
		for (const p of snapshot.seasonPlayers)
			if (latest.has(p.id)) expect.soft(p.team, p.id).toBe(latest.get(p.id));
	}
});
