import { ROLES } from "@rift-legends/contracts/roles";
import { describe, expect, it } from "vitest";
import { packagedDraftContent } from "../../content";
import { levelRows, levelsAt } from "./levels";
import { sample, scenario } from "./scenarios";

// The games the calibration bands read: who plays what, with which edge, and
// what `sample` keeps of each game.

const attributesOf = (
	setup: ReturnType<typeof scenario>,
	id: string,
): Record<string, number> => {
	const player = setup.match.players.find((p) => p.id === id);
	if (!player) throw new Error(`No player ${id}`);
	return player.attributes;
};

describe("scenario", () => {
	it("control: team a on blue with c0–c4 against team b with c5–c9", () => {
		const setup = scenario(0, 3, "control");
		expect(setup.seed).toBe(3);
		expect(setup.game).toBe(1);
		expect(setup.blue.team).toBe("a");
		expect(setup.red.team).toBe("b");
		expect(Object.values(setup.blue.roles)).toEqual([
			"c0",
			"c1",
			"c2",
			"c3",
			"c4",
		]);
		expect(Object.values(setup.red.roles)).toEqual([
			"c5",
			"c6",
			"c7",
			"c8",
			"c9",
		]);
		expect(Object.keys(setup.blue.roles)).toEqual([...ROLES]);
	});

	it("adds the edge to every attribute of team a only", () => {
		const plain = scenario(0, 0, "control");
		const edged = scenario(7, 0, "control");
		for (const role of ROLES) {
			const a = attributesOf(plain, `a-${role}`);
			const b = attributesOf(plain, `b-${role}`);
			expect(attributesOf(edged, `a-${role}`)).toEqual(
				Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + 7])),
			);
			expect(attributesOf(edged, `b-${role}`)).toEqual(b);
		}
		expect(edged.mental).not.toEqual(plain.mental);
	});

	it("packaged: draws two champions of each role's primary pool, one per side, the same for the same seed", () => {
		const setup = scenario(0, 5, "packaged");
		expect(scenario(0, 5, "packaged")).toEqual(setup);
		expect(scenario(0, 6, "packaged").blue.roles).not.toEqual(setup.blue.roles);
		const primary = new Map(
			packagedDraftContent.champions.map((c) => [c.id, c.positions[0]?.role]),
		);
		for (const role of ROLES) {
			expect(primary.get(setup.blue.roles[role])).toBe(role);
			expect(primary.get(setup.red.roles[role])).toBe(role);
			expect(setup.blue.roles[role]).not.toBe(setup.red.roles[role]);
		}
		// Same players as the control pool, without mains.
		expect(setup.draft.players.every((p) => p.mains.length === 0)).toBe(true);
		expect(setup.match.players).toEqual(
			scenario(0, 5, "control").match.players,
		);
		expect(setup.match.champions).not.toEqual(
			scenario(0, 5, "control").match.champions,
		);
	});

	it("real: plays each pairing of two full rosters once per side, on two seeds", () => {
		const even = scenario(0, 4, "real");
		const odd = scenario(0, 5, "real");
		expect(odd.blue).toEqual(even.red);
		expect(odd.red).toEqual(even.blue);
		expect(even.blue.team).not.toBe(even.red.team);
		expect(scenario(0, 6, "real").blue).not.toEqual(even.blue);
	});

	it("real: adds the edge to the blue team's five starters, within 0 to 100", () => {
		const plain = scenario(0, 4, "real");
		const edged = scenario(100, 4, "real");
		const minus = scenario(-100, 4, "real");
		expect(plain.match).toBe(scenario(0, 2, "real").match);
		const team = new Set(
			edged.draft.players
				.filter((p) => p.team === edged.blue.team)
				.map((p) => p.id),
		);
		const changed = edged.match.players.filter(
			(p) =>
				JSON.stringify(p.attributes) !==
				JSON.stringify(attributesOf(plain, p.id)),
		);
		expect(changed).toHaveLength(ROLES.length);
		for (const player of changed) {
			expect(team.has(player.id)).toBe(true);
			expect(Object.values(player.attributes).every((v) => v === 100)).toBe(
				true,
			);
			expect(
				Object.values(attributesOf(minus, player.id)).every((v) => v === 0),
			).toBe(true);
		}
	});
});

describe("sample", () => {
	const two = () => sample(2, 0, "control");

	it("plays seeds from `from` on: the second game of two is the first from seed 1", () => {
		expect(sample(1, 0, "control", 1)).toEqual([two()[1]]);
		expect(sample(0, 0, "control")).toEqual([]);
	});

	it("keeps what the bands read, consistent within each game", () => {
		for (const game of two()) {
			const [blue, red] = game.teams;
			if (!blue || !red) throw new Error("Two teams");
			expect(blue.kills + red.kills).toBe(game.kills);
			expect(["blue", "red"]).toContain(game.winner);
			expect(game.minutes).toBeGreaterThan(10);
			expect(game.towers).toBe(game.pace.towers.length);
			for (const team of [blue, red]) {
				const lines = ROLES.map((role) => team.line[role]);
				expect(lines.reduce((sum, l) => sum + l.kills, 0)).toBe(team.kills);
				const gold = lines.reduce((sum, l) => sum + l.goldShare, 0);
				expect(gold).toBeCloseTo(100, 6);
				const damage = lines.reduce((sum, l) => sum + l.damageShare, 0);
				expect(damage).toBeCloseTo(100, 6);
				for (const l of lines) {
					expect(l.csPerMinute).toBeGreaterThan(0);
					expect(l.dpm).toBeGreaterThan(0);
					expect(l.laneWins).toBeGreaterThanOrEqual(0);
				}
			}
			// Deaths of one team are kills of the other.
			// Lane trades: the support shares the bot's, the jungler has none.
			for (const team of [blue, red]) {
				expect(team.line.support.laneWins).toBe(team.line.bot.laneWins);
				expect(team.line.jungle.laneWins).toBe(0);
				const assists = ROLES.reduce((n, r) => n + team.line[r].assists, 0);
				expect(assists).toBeLessThanOrEqual(4 * team.kills);
			}
			expect(
				ROLES.reduce(
					(n, r) => n + blue.line[r].laneWins + red.line[r].laneWins,
					0,
				),
			).toBeGreaterThan(0);
			const deaths = (team: typeof blue) =>
				ROLES.reduce((sum, role) => sum + team.line[role].deaths, 0);
			expect(deaths(blue)).toBe(red.kills);
			expect(deaths(red)).toBe(blue.kills);
			// Total gold, as the pros' frame at 20:00: income and all, not only
			// what the events pay (K4).
			const { minute, ...total } = game.pace.gold[3] ?? { minute: 0 };
			expect(minute).toBe(20);
			expect(game.goldAt20).toEqual(total);
			const later = game.pace.gold[4];
			expect(game.goldAt25).toEqual(
				game.minutes > 25 ? { blue: later?.blue, red: later?.red } : null,
			);
			expect(game.finalGold.blue + game.finalGold.red).toBeGreaterThanOrEqual(
				game.goldAt20.blue + game.goldAt20.red,
			);
			expect(game.plays.shutdowns).toBeLessThanOrEqual(game.kills);
			expect(game.plays.aces).toBeLessThanOrEqual(game.kills);
			expect(game.streaks.every((s) => ROLES.includes(s.role))).toBe(true);
			if (game.kills > 0) expect(game.plays.firstBloodMinute).not.toBeNull();
		}
	});
});

describe("levelsAt and levelRows (K41)", () => {
	const snapshot = (minute: number, level: number) => ({
		minute,
		players: Array.from({ length: 10 }, (_, i) => ({
			level: i === 0 ? level : undefined,
		})),
	});

	it("reads the ten levels at 5, 10 … 30 minutes, skipping the nexus' last snapshot", () => {
		const levels = levelsAt([
			snapshot(4, 3),
			snapshot(5, 4),
			snapshot(10, 7),
			snapshot(12, 8),
			snapshot(15, 9),
		] as never);
		expect(levels).toEqual({
			5: [4, 1, 1, 1, 1, 1, 1, 1, 1, 1],
			10: [7, 1, 1, 1, 1, 1, 1, 1, 1, 1],
		});
	});

	it("gives each role's median level of both sides at each minute, and the pro's", () => {
		const games = [
			{ levels: { 5: [5, 4, 5, 3, 3, 6, 4, 5, 3, 2] } },
			{ levels: { 5: [7, 4, 5, 3, 3, 9, 4, 5, 3, 2] } },
			{ levels: {} },
		];
		const rows = levelRows(games);
		expect(rows).toHaveLength(ROLES.length * 6);
		const top5 = rows.find((r) => r.role === "top" && r.minute === 5);
		// Top levels 5, 6, 7 and 9: the median of an even list is the upper one.
		expect(top5).toMatchObject({ sim: 7, players: 4 });
		expect(top5?.pro).toBeGreaterThan(0);
		expect(top5?.pro).toBeLessThanOrEqual(18);
		const support5 = rows.find((r) => r.role === "support" && r.minute === 5);
		expect(support5).toMatchObject({ sim: 3, players: 4 });
		const top30 = rows.find((r) => r.role === "top" && r.minute === 30);
		expect(top30).toMatchObject({ sim: 0, players: 0 });
	});
});
