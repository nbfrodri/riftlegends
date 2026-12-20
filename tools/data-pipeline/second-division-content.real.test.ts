import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aiContent, matchContent } from "@rift-legends/contracts";
import { staffMember } from "@rift-legends/contracts/staff";
import { beforeAll, expect, test } from "vitest";
import { buildContent } from "./content.ts";
import { groupBy } from "./normalization.ts";
import { secondDivisions } from "./scope.ts";

// Plan 53, D5–D10, D12 and B1 on the committed content.

const dir = fileURLToPath(
	new URL("../../packages/core/content/real/", import.meta.url),
);

interface Player {
	id: string;
	team: string;
	role: string;
	handle: string;
	level: number;
	leader: boolean;
	attributes: Record<string, number>;
	mastery: unknown;
	[key: string]: unknown;
}
interface Team {
	id: string;
	league: string;
	seed: number;
}

let files: Record<string, string>;
const rows = <Row>(file: string): Row[] => JSON.parse(files[file] ?? "");
beforeAll(async () => {
	files = await buildContent();
});

/** The player the core fields in each role: the last of the team's rows. */
function starters(players: readonly Player[]) {
	const last = new Map<string, Player>();
	for (const player of players)
		last.set(`${player.team}/${player.role}`, player);
	return [...last.values()];
}

const median = (values: readonly number[]) => {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length / 2;
	return Number.isInteger(middle)
		? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
		: (sorted[Math.floor(middle)] ?? 0);
};

function startersByLeague(players: Player[], teams: Team[]) {
	const league = new Map(teams.map((team) => [team.id, team.league]));
	return groupBy(starters(players), (player) => league.get(player.team) ?? "");
}

test("D6 the median starter of each second division is 4 to 12 below its top league's", () => {
	const top = startersByLeague(rows("players.json"), rows("teams.json"));
	const second = startersByLeague(
		rows("second-division-players.json"),
		rows("second-division-teams.json"),
	);
	const divisions = secondDivisions.filter(({ id }) => second.has(id));
	expect(divisions).toHaveLength(12);
	for (const { id, top: league } of divisions) {
		const m = median((top.get(league) ?? []).map(({ level }) => level));
		const level = median((second.get(id) ?? []).map(({ level }) => level));
		expect
			.soft(level, `${id} against ${league} (${m})`)
			.toBeGreaterThanOrEqual(m - 12);
		expect
			.soft(level, `${id} against ${league} (${m})`)
			.toBeLessThanOrEqual(m - 4);
	}
});

test("D8 every second-division team is seeded after the top teams", () => {
	const top = rows<Team>("teams.json");
	const second = rows<Team>("second-division-teams.json");
	expect(second.map(({ seed }) => seed)).toEqual(
		second.map((_, index) => top.length + index + 1),
	);
});

test("D9 academies join a second-division team and a top club of its region, one each", () => {
	const links = rows<{ club: string; academy: string }>("academies.json");
	const top = new Map(rows<Team>("teams.json").map((t) => [t.id, t.league]));
	const second = new Map(
		rows<Team>("second-division-teams.json").map((t) => [t.id, t.league]),
	);
	const region = new Map(secondDivisions.map(({ id, top }) => [id, top]));
	for (const { club, academy } of links)
		expect(region.get(second.get(academy) ?? ""), academy).toBe(top.get(club));
	expect(new Set(links.map(({ club }) => club)).size).toBe(links.length);
	expect(new Set(links.map(({ academy }) => academy)).size).toBe(links.length);
	const academyOf = new Map(links.map(({ club, academy }) => [club, academy]));
	expect(
		[...top]
			.filter(([, league]) => league === "LCK")
			.map(([id]) => id)
			.sort(),
	).toEqual([...academyOf.keys()].filter((id) => top.get(id) === "LCK").sort());
	expect(academyOf.get("G2 Esports")).toBe("G2 NORD");
	expect(academyOf.get("Karmine Corp")).toBe("Karmine Corp Blue");
});

test("D10 the staff of the second divisions follows the rule of #1437", () => {
	const staff = rows<Record<string, unknown>>("second-division-staff.json");
	const teams = new Set(
		rows<Team>("second-division-teams.json").map(({ id }) => id),
	);
	expect(staff.length).toBeGreaterThan(50);
	for (const member of staff) {
		expect(staffMember.safeParse(member).success, String(member.id)).toBe(true);
		expect(teams.has(String(member.team)), String(member.id)).toBe(true);
	}
	const topStaff = new Set(
		rows<{ id: string }>("staff.json").map(({ id }) => id),
	);
	expect(staff.filter(({ id }) => topStaff.has(String(id)))).toEqual([]);
});

test("second-division players and teams have the shape of the top ones, with unique ids and handles", () => {
	const players = rows<Player>("second-division-players.json");
	const teams = rows<Team>("second-division-teams.json");
	const draft = aiContent.shape.players.element;
	const match = matchContent.shape.players.element;
	for (const { attributes, leader, mastery, ...rest } of players) {
		expect(draft.safeParse(rest).success, rest.id).toBe(true);
		expect(
			match.safeParse({ id: rest.id, attributes, leader, mastery }).success,
			rest.id,
		).toBe(true);
	}
	for (const team of teams)
		expect(
			matchContent.shape.teams.element.safeParse(team).success,
			team.id,
		).toBe(true);
	const top = rows<Player>("players.json");
	const topTeams = rows<Team>("teams.json");
	const ids = [...top, ...players, ...topTeams, ...teams].map(({ id }) => id);
	expect(new Set(ids).size).toBe(ids.length);
	const handles = [...top, ...players].map(({ handle }) =>
		handle.toLowerCase(),
	);
	expect(new Set(handles).size).toBe(handles.length);
	for (const id of teams.map((team) => team.id))
		expect(
			players.filter((p) => p.team === id && p.leader),
			id,
		).toHaveLength(1);
});

test("D12 the second divisions change no byte of the top content", async () => {
	const copy = await mkdtemp(join(tmpdir(), "rift-top-only-"));
	try {
		await cp(dir, copy, {
			recursive: true,
			filter: (source) =>
				!source.includes("second-division") &&
				!source.endsWith("academies.json"),
		});
		const alone: Record<string, string> = await buildContent(copy);
		for (const file of [
			"players.json",
			"teams.json",
			"staff.json",
			"provenance.json",
		])
			expect(alone[file], file).toBe(files[file]);
		expect(alone["second-division-players.json"]).toBe("[\n\n]\n");
	} finally {
		await rm(copy, { recursive: true, force: true });
	}
});

test("B1 the packaged second-division content stays under 3.5 MB", async () => {
	const bytes = (
		await Promise.all(
			[
				"second-division-players.json",
				"second-division-teams.json",
				"second-division-staff.json",
				"academies.json",
			].map((file) => readFile(join(dir, file))),
		)
	).reduce((sum, body) => sum + body.length, 0);
	expect(bytes).toBeLessThanOrEqual(3.5 * 1024 * 1024);
});
