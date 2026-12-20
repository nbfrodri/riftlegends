import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RealSnapshot } from "@rift-legends/contracts/real-snapshot";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Client } from "./client.ts";
import { game, line, snapshot } from "./player-team-content.fixtures.ts";
import {
	closeRoleGaps,
	fillRoleGaps,
	keepUnfilledLeagues,
	roleGaps,
} from "./roster-gaps.ts";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "rift-gaps-"));
});
afterEach(async () => rm(dir, { recursive: true, force: true }));

const roles = ["top", "jungle", "mid", "bot", "support"] as const;
const player = (team: string, role: (typeof roles)[number]) => ({
	id: `${team}-${role}-real`,
	name: `${team} ${role}`,
	role,
	sub: false,
	team,
});

/** Alpha lost its support to another team after the last split. */
function source(): RealSnapshot {
	const base = snapshot([game(0, [line("Alpha-top-real")])]);
	return {
		...base,
		seasonPlayers: [
			...roles
				.filter((role) => role !== "support")
				.map((r) => player("Alpha", r)),
			...roles.map((r) => player("Beta", r)),
		],
	};
}

const current = (rows: Record<string, string>[]) =>
	rows.map((row) => ({ Link: row.Link ?? "", Team: "Alpha Esports", ...row }));

test("a team without a player in a role is reported", () => {
	expect(roleGaps(source())).toEqual([
		{ team: "Alpha", name: "Alpha Esports", role: "support" },
	]);
});

test("the gap is filled with a real player of the current roster, never a placeholder", () => {
	const {
		snapshots: [filled],
	} = fillRoleGaps(
		[source()],
		current([
			{ Link: "Retired", Player: "Retired", Role: "Support", Retired: "1" },
			{ Link: "Coach", Player: "Coach", Role: "Coach" },
			{ Link: "Zed", Player: "Zed", Role: "Support" },
			{ Link: "Abe", Player: "Abe", Role: "Support" },
		]),
	);
	const added = filled?.seasonPlayers.filter(
		(row) => row.team === "Alpha" && row.role === "support",
	);
	expect(added).toEqual([
		{
			id: "Abe",
			name: "Abe",
			role: "support",
			sub: false,
			noGames: true,
			team: "Alpha",
		},
	]);
	expect(roleGaps(filled as RealSnapshot)).toEqual([]);
});

test("a player already on another team is not borrowed", () => {
	const taken = source();
	const {
		snapshots: [filled],
	} = fillRoleGaps(
		[taken],
		current([
			{ Link: "Beta-support-real", Player: "Beta support", Role: "Support" },
			{ Link: "Free", Player: "Free", Role: "Support" },
		]),
	);
	expect(filled?.seasonPlayers.find((row) => row.id === "Free")?.team).toBe(
		"Alpha",
	);
});

test("with nobody to fill a role the gap is reported and nobody is invented", () => {
	const { snapshots, unfilled } = fillRoleGaps([source()], []);
	expect(unfilled).toEqual([
		{ league: "LCK", team: "Alpha", name: "Alpha Esports", role: "support" },
	]);
	expect(roleGaps(snapshots[0] as RealSnapshot)).toHaveLength(1);
});

/** The published snapshot, where Dorian held Alpha's support slot. */
function published(holder = "Dorian"): RealSnapshot {
	const base = source();
	return {
		...base,
		seasonPlayers: [
			...base.seasonPlayers,
			{
				id: holder,
				name: holder,
				role: "support",
				sub: false,
				noGames: true,
				team: "Alpha",
			},
		],
	};
}

test("a free agent who held the slot in the published snapshot fills the gap", () => {
	const { snapshots, unfilled } = fillRoleGaps(
		[source()],
		[{ Link: "Dorian", Player: "Dorian", Team: "", Role: "Support" }],
		undefined,
		undefined,
		[published()],
	);
	expect(unfilled).toEqual([]);
	expect(
		snapshots[0]?.seasonPlayers.filter(
			(row) => row.team === "Alpha" && row.role === "support",
		),
	).toEqual([
		{
			id: "Dorian",
			name: "Dorian",
			role: "support",
			sub: false,
			noGames: true,
			team: "Alpha",
		},
	]);
});

test("a former holder who joined another team, retired or is already taken does not fill the gap", () => {
	for (const row of [
		{ Link: "Dorian", Player: "Dorian", Team: "Gamma", Role: "Support" },
		{
			Link: "Dorian",
			Player: "Dorian",
			Team: "",
			Role: "Support",
			Retired: "1",
		},
	])
		expect(
			fillRoleGaps([source()], [row], undefined, undefined, [published()])
				.unfilled,
		).toHaveLength(1);
	expect(
		fillRoleGaps(
			[source()],
			[
				{
					Link: "Beta-support-real",
					Player: "Beta support",
					Team: "",
					Role: "Support",
				},
			],
			undefined,
			undefined,
			[published("Beta-support-real")],
		).unfilled,
	).toHaveLength(1);
	// A free agent who never held the slot is not a stand-in either.
	expect(
		fillRoleGaps(
			[source()],
			[{ Link: "Stranger", Player: "Stranger", Team: "", Role: "Support" }],
			undefined,
			undefined,
			[published()],
		).unfilled,
	).toHaveLength(1);
});

test("a league with an unfilled gap keeps its published file; the others update", () => {
	const gapped = source();
	const other = snapshot([game(0, [line("Alpha-top-real")])], "LEC");
	const result = keepUnfilledLeagues(fillRoleGaps([gapped, other], []), [
		published(),
	]);
	expect(result.publish.map(({ league }) => league.id)).toEqual(["LEC"]);
	expect(result.stale).toEqual([
		{ league: "LCK", team: "Alpha", name: "Alpha Esports", role: "support" },
	]);
});

test("an unfilled gap in a league never published before fails the pipeline", () => {
	expect(() => keepUnfilledLeagues(fillRoleGaps([source()], []), [])).toThrow(
		/No real support found for Alpha Esports \(LCK\)/,
	);
});

test("closing the gaps queries the Players table once, only for teams with gaps", async () => {
	const urls: URL[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		urls.push(new URL(String(input)));
		return Response.json({
			cargoquery: [
				{
					title: {
						Link: "Real Support (Legal Name)",
						Player: "Real Support",
						Team: "Alpha Esports",
						Role: "Support",
					},
				},
			],
		});
	});
	const client = new Client({ cacheDir: dir, fetch, sleep: async () => {} });
	const [closed] = (await closeRoleGaps(client, [source()])).snapshots;
	expect(urls).toHaveLength(1);
	expect(urls[0]?.searchParams.get("tables")).toBe("Players");
	expect(urls[0]?.searchParams.get("where")).toContain("'Alpha Esports'");
	expect(urls[0]?.searchParams.get("where")).not.toContain("Beta Esports");
	expect(roleGaps(closed as RealSnapshot)).toEqual([]);
	expect(JSON.stringify(closed)).not.toContain("Legal Name");
	await closeRoleGaps(client, [closed as RealSnapshot]);
	expect(fetch).toHaveBeenCalledTimes(1);
});

test("closing the gaps looks up the former holders by handle", async () => {
	const wheres: string[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		const where = new URL(String(input)).searchParams.get("where") ?? "";
		wheres.push(where);
		return Response.json({
			cargoquery: where.startsWith("ID IN")
				? [
						{
							title: {
								Link: "Dorian",
								Player: "Dorian",
								Team: "",
								Role: "Support",
							},
						},
					]
				: [],
		});
	});
	const client = new Client({ cacheDir: dir, fetch, sleep: async () => {} });
	const { snapshots, unfilled } = await closeRoleGaps(
		client,
		[source()],
		undefined,
		undefined,
		[published()],
	);
	expect(wheres.map((where) => where.split(" ")[0])).toEqual(["Team", "ID"]);
	expect(wheres[1]).toContain("'Dorian'");
	expect(unfilled).toEqual([]);
	expect(roleGaps(snapshots[0] as RealSnapshot)).toEqual([]);
});

test("top reservations ignore case when filling roles", () => {
	const result = fillRoleGaps(
		[source()],
		current([{ Link: "AbE", Player: "AbE", Role: "Support" }]),
		undefined,
		undefined,
		[],
		new Set(["abe"]),
	);
	expect(result.unfilled).toHaveLength(1);
});
