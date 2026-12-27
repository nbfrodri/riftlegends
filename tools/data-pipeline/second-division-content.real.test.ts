import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { aiContent, matchContent } from "@rift-legends/contracts";
import { realSnapshotSchema } from "@rift-legends/contracts/real-snapshot";
import { staffMember } from "@rift-legends/contracts/staff";
import { beforeAll, expect, test } from "vitest";
import { bridgePairs, levelIn } from "./bridge-players.ts";
import { buildContent } from "./content.ts";
import { leagueMemberExceptions, leagueTeamIds } from "./league-members.ts";
import { minBridgePlayers } from "./league-points.ts";
import { groupBy } from "./normalization.ts";
import { secondDivisionDir, secondDivisions, snapshotFile } from "./scope.ts";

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
	sub: boolean;
	[key: string]: unknown;
}
interface Team {
	id: string;
	chemistry: { a: string; b: string }[];
	league: string;
	seed: number;
}

let files: Record<string, string>;
const rows = <Row>(file: string): Row[] => JSON.parse(files[file] ?? "");
beforeAll(async () => {
	files = await buildContent();
});

/** The players the core fields: the one of each role who is not a sub. */
const starters = (players: readonly Player[]) =>
	players.filter(({ sub }) => !sub);

test("each club has one starter per role, and its chemistry and leader are theirs (#2143)", () => {
	const players = rows<Player>("second-division-players.json");
	const wrong = rows<Team>("second-division-teams.json").filter((team) => {
		const own = players.filter((player) => player.team === team.id);
		const five = starters(own);
		const ids = new Set(five.map(({ id }) => id));
		const calling = own.filter(({ leader }) => leader);
		return !(
			new Set(five.map(({ role }) => role)).size === five.length &&
			five.length === new Set(own.map(({ role }) => role)).size &&
			team.chemistry.every(({ a, b }) => ids.has(a) && ids.has(b)) &&
			calling.length === Math.min(1, own.length) &&
			calling.every(({ id }) => ids.has(id))
		);
	});
	expect(wrong.map(({ id }) => id)).toEqual([]);
});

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

interface Points {
	league: string;
	points: number;
	rule: "bridge" | "median";
	bridgePlayers: number;
	value: number;
}

async function snapshotOf(file: string) {
	return realSnapshotSchema.parse(
		JSON.parse(await readFile(join(dir, file), "utf8")),
	);
}

/** Median gap (second minus top) of the bridge players with these points. */
async function bridgeGap(division: string, league: string, points: number) {
	const second = await snapshotOf(
		join(secondDivisionDir, snapshotFile(division)),
	);
	const top = await snapshotOf(snapshotFile(league));
	const pairs = bridgePairs(top, second);
	const inTop = levelIn(top);
	const inSecond = levelIn(second, points);
	const gaps = pairs.map(
		({ player, role }) => inSecond(player, role) - inTop(player, role),
	);
	return { players: pairs.length, median: median(gaps) };
}

test("D6 the league points: bridge players rate the same in both leagues, else the median starter sits at M − 8", async () => {
	const top = startersByLeague(rows("players.json"), rows("teams.json"));
	const second = startersByLeague(
		rows("second-division-players.json"),
		rows("second-division-teams.json"),
	);
	const points = new Map(
		rows<Points>("second-division-points.json").map((row) => [row.league, row]),
	);
	const divisions = secondDivisions.filter(({ id }) => second.has(id));
	expect(divisions).toHaveLength(12);
	expect([...points.keys()].sort()).toEqual(
		divisions.map(({ id }) => id).sort(),
	);
	for (const { id, top: league } of divisions) {
		const m = median((top.get(league) ?? []).map(({ level }) => level));
		const level = median((second.get(id) ?? []).map(({ level }) => level));
		const row = points.get(id);
		const label = `${id} against ${league} (${m}): ${JSON.stringify(row)}`;
		// Hard check of the user's decision (20-12): never above its top league.
		expect.soft(level, label).toBeLessThanOrEqual(m);
		if (row?.rule === "median") {
			expect.soft(row.bridgePlayers, label).toBeLessThan(minBridgePlayers);
			expect.soft(level, label).toBeGreaterThanOrEqual(m - 9);
			expect.soft(level, label).toBeLessThanOrEqual(m - 7);
			expect.soft(row.value, label).toBe(level);
		} else {
			expect
				.soft(row?.bridgePlayers, label)
				.toBeGreaterThanOrEqual(minBridgePlayers);
			// Recomputed here, not read from the row.
			const gap = await bridgeGap(id, league, row?.points ?? 0);
			expect.soft(gap.players, label).toBe(row?.bridgePlayers);
			expect.soft(Math.abs(gap.median), label).toBeLessThanOrEqual(1);
			expect.soft(gap.median, label).toBe(row?.value);
		}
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

test("D12 without the second divisions the top content is the committed one, byte for byte", async () => {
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
			expect(alone[file], file).toBe(await readFile(join(dir, file), "utf8"));
		expect(alone["second-division-players.json"]).toBe("[\n\n]\n");
	} finally {
		await rm(copy, { recursive: true, force: true });
	}
});

test("every season player of a second-division team in its league comes out", async () => {
	const out = new Set(
		rows<Player>("second-division-players.json").map(({ id }) => id),
	);
	for (const { id } of secondDivisions) {
		const body = await readFile(
			join(dir, secondDivisionDir, snapshotFile(id)),
			"utf8",
		).catch(() => undefined);
		if (body === undefined) continue;
		const snapshot = realSnapshotSchema.parse(JSON.parse(body));
		const inLeague = leagueTeamIds(snapshot, leagueMemberExceptions);
		const missing = snapshot.seasonPlayers
			.filter((p) => inLeague.has(p.team) && !out.has(p.id))
			.map((p) => p.id);
		expect(missing, id).toEqual([]);
	}
});

test("B1 the packaged second-division content stays under 3.5 MB", async () => {
	const bytes = (
		await Promise.all(
			[
				"second-division-players.json",
				"second-division-teams.json",
				"second-division-staff.json",
				"second-division-points.json",
				"academies.json",
			].map((file) => readFile(join(dir, file))),
		)
	).reduce((sum, body) => sum + body.length, 0);
	expect(bytes).toBeLessThanOrEqual(3.5 * 1024 * 1024);
});
