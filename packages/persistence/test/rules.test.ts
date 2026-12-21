import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { matchContent } from "@rift-legends/contracts";
import { packagedMatchContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import {
	withEarlyFade,
	withElderAfterSoul,
	withInhibitorGold,
	withLevelsAndItems,
	withPlayChances,
	withRebuildingNexusTowers,
	withStructurePace,
} from "../rules";
import { tempDir, writeFrozen } from "./toy";

// The v4 migration of a career's content copy (#904, #883): the rules of a
// copy saved before them get what this build's match reads. Without them the
// nexus towers of an old career never count as down, and its games never end.

const dir = tempDir();

const OLD_RULES = {
	objectives: {
		grub: { first: 480, despawn: 885 },
		dragon: { first: 300, respawn: 300 },
		herald: { first: 900, respawn: 360 },
		baron: { first: 1200, respawn: 360 },
		elder: { first: 2100, respawn: 360 },
	},
	inhibitorRespawn: 300,
	deathTimer: { step: 30 },
	economy: { passive: 1230, kill: 100, tower: 1500, inhibitor: 500 },
	blueSide: 80000,
};

const copy = (rules: object) =>
	JSON.stringify({ content: { players: [] }, match: { players: [], rules } });

const rulesOf = (json: string) => JSON.parse(json).match.rules;

describe("the content copy with the rules of #904", () => {
	it("gives the nexus towers their respawn and bounty, and the herald its despawn", () => {
		expect(rulesOf(withRebuildingNexusTowers(copy(OLD_RULES)))).toEqual({
			...OLD_RULES,
			objectives: {
				...OLD_RULES.objectives,
				herald: { first: 900, despawn: 1185 },
			},
			nexusTowerRespawn: 180,
			economy: { ...OLD_RULES.economy, rebuiltNexusTower: 250 },
		});
	});

	it("keeps the herald's own first second", () => {
		const early = {
			...OLD_RULES,
			objectives: {
				...OLD_RULES.objectives,
				herald: { first: 480, respawn: 360 },
			},
		};
		expect(
			rulesOf(withRebuildingNexusTowers(copy(early))).objectives.herald,
		).toEqual({ first: 480, despawn: 765 });
	});

	it("does nothing to a copy that has them", () => {
		const migrated = withRebuildingNexusTowers(copy(OLD_RULES));
		expect(withRebuildingNexusTowers(migrated)).toBe(migrated);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withRebuildingNexusTowers(json)).toBe(json);
	});
});

describe("a saved career of schema v3", () => {
	it("opens with the rules of #904 in its content copy", () => {
		const path = join(dir(), "v3.sqlite");
		writeFrozen(path, "schema-v3.sql");

		openCareer(path).close();

		const saved = new DatabaseSync(path);
		const { json } = saved.prepare("SELECT json FROM content").get() as {
			json: string;
		};
		saved.close();
		const rules = rulesOf(json);
		expect(rules.nexusTowerRespawn).toBe(180);
		expect(rules.economy.rebuiltNexusTower).toBe(250);
		expect(rules.objectives.herald).toEqual({ first: 900, despawn: 1185 });
	});
});

// The v5 migration (plan 38, #1115): a career saved with the old gold plays
// with the rules of this build, always: the gold, the weight of the gold lead
// and the commit of a win by one player are part of the calibration of the
// whole simulation.

const V4_RULES = {
	...OLD_RULES,
	nexusTowerRespawn: 180,
	conversion: { commit: [6000, 9000, 10000, 10000, 10000], closeWithUp: 2 },
	goldLeadPoints: 300000,
	goldMaxPoints: 250000,
	economy: {
		passive: 1230,
		kill: 100,
		assist: 50,
		tower: 1500,
		rebuiltNexusTower: 250,
		inhibitor: 500,
		grub: 150,
	},
};

describe("the content copy with the rules of #1115", () => {
	const migrated = () => rulesOf(withStructurePace(copy(V4_RULES)));
	const packaged = packagedMatchContent.rules;

	it("sets the gold of this build: farm, towers and inhibitors", () => {
		const { economy } = migrated();
		expect(economy.passive).toBe(packaged.economy.passive);
		expect(economy.tower).toBe(packaged.economy.tower);
		// Frozen: a later build changed the inhibitor again (v8).
		expect(economy.inhibitor).toBe(1300);
	});

	it("sets the weight of the gold lead and the commit of a win by one player", () => {
		const rules = migrated();
		expect(rules.goldLeadPoints).toBe(packaged.goldLeadPoints);
		expect(rules.goldMaxPoints).toBe(packaged.goldMaxPoints);
		expect(rules.conversion.commit).toEqual(packaged.conversion.commit);
	});

	it("sets it whatever the copy had", () => {
		const own = {
			...V4_RULES,
			goldLeadPoints: 1,
			goldMaxPoints: 2,
			conversion: { ...V4_RULES.conversion, commit: [1, 9000, 10000] },
			economy: { ...V4_RULES.economy, passive: 999, tower: 1, inhibitor: 2 },
		};
		const rules = rulesOf(withStructurePace(copy(own)));
		expect(rules.economy).toEqual(migrated().economy);
		expect(rules.goldLeadPoints).toBe(migrated().goldLeadPoints);
		expect(rules.conversion.commit[0]).toBe(migrated().conversion.commit[0]);
	});

	it("keeps the rest of the economy and of the rules", () => {
		const {
			passive: _,
			tower: __,
			inhibitor: ___,
			...rest
		} = migrated().economy;
		const {
			passive: ____,
			tower: _____,
			inhibitor: ______,
			...kept
		} = V4_RULES.economy;
		expect(rest).toEqual(kept);
		expect(migrated().blueSide).toBe(80000);
		expect(migrated().conversion.closeWithUp).toBe(2);
		expect(migrated().conversion.commit.slice(1)).toEqual([
			9000, 10000, 10000, 10000,
		]);
	});

	it("does the same twice (P2)", () => {
		const once = withStructurePace(copy(V4_RULES));
		expect(withStructurePace(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withStructurePace(json)).toBe(json);
	});
});

// The v8 migration (plan 38, #1133): an inhibitor pays what this build says,
// since two of them down end the game now and the lead no longer needs them to
// be worth so much.

describe("the content copy with the rules of #1133", () => {
	const migrated = (rules: object = V4_RULES) =>
		rulesOf(withInhibitorGold(copy(rules)));

	it("sets what an inhibitor pays, whatever the copy had", () => {
		expect(migrated().economy.inhibitor).toBe(
			packagedMatchContent.rules.economy.inhibitor,
		);
		expect(
			migrated({
				...V4_RULES,
				economy: { ...V4_RULES.economy, inhibitor: 1300 },
			}).economy.inhibitor,
		).toBe(packagedMatchContent.rules.economy.inhibitor);
	});

	it("keeps the rest of the economy and of the rules", () => {
		const { inhibitor: _, ...rest } = migrated().economy;
		const { inhibitor: __, ...kept } = V4_RULES.economy;
		expect(rest).toEqual(kept);
		expect(migrated().goldLeadPoints).toBe(V4_RULES.goldLeadPoints);
		expect(migrated().conversion).toEqual(V4_RULES.conversion);
	});

	it("does the same twice (P2)", () => {
		const once = withInhibitorGold(copy(V4_RULES));
		expect(withInhibitorGold(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withInhibitorGold(json)).toBe(json);
	});
});

// The v9 migration (plan 35, #905): the elder comes six minutes after the
// soul, so its rules lose the time of their own the match no longer reads.

describe("the content copy with the elder of #905", () => {
	const migrated = (rules: object = V4_RULES) =>
		rulesOf(withElderAfterSoul(copy(rules)));

	it("leaves the elder its respawn and no time of its own", () => {
		expect(migrated().objectives.elder).toEqual({ respawn: 360 });
		expect(migrated().objectives.elder).toEqual(
			packagedMatchContent.rules.objectives.elder,
		);
	});

	it("keeps a respawn of its own and the rest of the rules", () => {
		const own = {
			...V4_RULES,
			objectives: {
				...V4_RULES.objectives,
				elder: { first: 2000, respawn: 300 },
			},
		};
		const rules = migrated(own);
		expect(rules.objectives).toEqual({
			...V4_RULES.objectives,
			elder: { respawn: 300 },
		});
		const { objectives: _, ...rest } = rules;
		const { objectives: __, ...kept } = V4_RULES;
		expect(rest).toEqual(kept);
	});

	it("does nothing to a copy that has it (P2)", () => {
		const once = withElderAfterSoul(copy(V4_RULES));
		expect(withElderAfterSoul(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withElderAfterSoul(json)).toBe(json);
	});
});

describe("a saved career of schema v8", () => {
	it("opens with the elder of #905 in its content copy", () => {
		const path = join(dir(), "v8-elder.sqlite");
		writeFrozen(path, "schema-v8.sql");

		openCareer(path).close();

		const saved = new DatabaseSync(path);
		const { json } = saved.prepare("SELECT json FROM content").get() as {
			json: string;
		};
		saved.close();
		expect(rulesOf(json).objectives.elder).toEqual({ respawn: 360 });
	});
});

// The v10 migration (plan 08, #338): each player levels with his own
// experience and buys items with his gold, so the copy drops the level curve
// and the haste curve and takes the experience, the items and the spikes of
// this build.

describe("the content copy with the levels and items of #338", () => {
	const V9_RULES = {
		...V4_RULES,
		levelCurve: { top: [10, 20], jungle: [10, 20] },
		ultHaste: [0, 0, 10],
	};
	const migrated = (rules: object = V9_RULES) =>
		rulesOf(withLevelsAndItems(copy(rules)));
	const packaged = packagedMatchContent.rules;

	it("drops the level curve and the haste curve", () => {
		expect(migrated()).not.toHaveProperty("levelCurve");
		expect(migrated()).not.toHaveProperty("ultHaste");
	});

	it("takes the experience, the items and the spikes of this build", () => {
		expect(migrated().experience).toEqual(packaged.experience);
		expect(migrated().items).toEqual(packaged.items);
		expect(migrated().spikes).toEqual(packaged.spikes);
	});

	it("keeps the rest of the rules", () => {
		const { experience: _, items: __, spikes: ___, ...rest } = migrated();
		const { levelCurve: ____, ultHaste: _____, ...kept } = V9_RULES;
		expect(rest).toEqual(kept);
	});

	it("does the same twice (P2)", () => {
		const once = withLevelsAndItems(copy(V9_RULES));
		expect(withLevelsAndItems(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withLevelsAndItems(json)).toBe(json);
	});
});

// The v18 migration (plan 08, #354): the early compositions of a saved career
// fade as those of a new one.

describe("the content copy with the early fade of #354", () => {
	const migrated = (rules: object = V4_RULES) =>
		rulesOf(withEarlyFade(copy(rules)));
	const FADE = {
		earlyConvertLead: 500,
		earlyFadeFrom: 20,
		earlyFadeTo: 30,
		earlyFadePoints: 150_000,
	};

	it("takes the fade of this build, whatever the copy had, and keeps the rest", () => {
		expect(packagedMatchContent.rules).toMatchObject(FADE);
		expect(migrated()).toEqual({ ...V4_RULES, ...FADE });
		expect(migrated({ ...V4_RULES, earlyFadePoints: 1 })).toEqual(migrated());
	});

	it("does the same twice (P2)", () => {
		const once = withEarlyFade(copy(V4_RULES));
		expect(withEarlyFade(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withEarlyFade(json)).toBe(json);
	});
});

// The v19 migration (plan 35, #1347): the chances of the plays, which were in
// the code, in the rules of the content copy.

describe("the content copy with the chances of the plays of #1347", () => {
	const PLAYS = {
		dragon: { first: 2525, later: 5590 },
		grub: { contest: 5000, split: 2400 },
		gank: {
			chance: 1100,
			skirmishing: 50,
			lanePressure: 50,
			tempo: { slow: -1000, balanced: 0, fast: 1000 },
		},
		soloKill: 1300,
		roam: 8700,
		diveTurret: 3_800_000,
		siege: { pitPriority: 1_500_000, lanePressure: 1500 },
	};

	it("takes the plays of this build and keeps the rest, its own values included", () => {
		expect(packagedMatchContent.rules.plays).toEqual(PLAYS);
		const custom = { ...V4_RULES, goldMaxPoints: 123 };
		expect(rulesOf(withPlayChances(copy(custom)))).toEqual({
			...custom,
			plays: PLAYS,
		});
	});

	it("does the same twice (P2)", () => {
		const once = withPlayChances(copy(V4_RULES));
		expect(withPlayChances(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withPlayChances(json)).toBe(json);
	});
});

describe.each([17, 18])("a saved career of schema v%i", (version) => {
	it("opens with the rules of this build in a copy the match accepts", () => {
		const path = join(dir(), "career.sqlite");
		writeFrozen(path, `schema-v${version}.sql`);

		openCareer(path).close();

		const saved = new DatabaseSync(path);
		const { json } = saved.prepare("SELECT json FROM content").get() as {
			json: string;
		};
		saved.close();
		expect(matchContent.safeParse(JSON.parse(json).match).success).toBe(true);
	});
});

describe.each([
	["schema-v4.sql", "v4"],
	["schema-v7.sql", "v7"],
	["schema-v8.sql", "v8"],
	["schema-v9.sql", "v9"],
	["schema-v18.sql", "v18"],
])("a saved career of %s", (file, name) => {
	const open = () => {
		const path = join(dir(), `${name}.sqlite`);
		const db = new DatabaseSync(writeFrozen(path, file));
		const facts = () =>
			db
				.prepare("SELECT position, type, fact FROM facts ORDER BY position")
				.all();
		const before = facts();
		db.close();
		openCareer(path).close();
		const saved = new DatabaseSync(path);
		const { json } = saved.prepare("SELECT json FROM content").get() as {
			json: string;
		};
		const after = saved
			.prepare("SELECT position, type, fact FROM facts ORDER BY position")
			.all();
		saved.close();
		return { rules: rulesOf(json), before, after };
	};

	it("opens with the gold of this build, the same as a new career (P3)", () => {
		const { rules } = open();
		expect(rules.economy).toEqual(packagedMatchContent.rules.economy);
	});

	it("opens with the levels and items of this build (#338)", () => {
		const { rules } = open();
		expect(rules).not.toHaveProperty("levelCurve");
		expect(rules).not.toHaveProperty("ultHaste");
		expect(rules.experience).toEqual(packagedMatchContent.rules.experience);
		expect(rules.items).toEqual(packagedMatchContent.rules.items);
		expect(rules.spikes).toEqual(packagedMatchContent.rules.spikes);
	});

	it("opens with the chances of the plays of this build (#1347)", () => {
		expect(open().rules.plays).toEqual(packagedMatchContent.rules.plays);
	});

	it("keeps the facts it saved, the series it had started included (P3)", () => {
		const { before, after } = open();
		expect(before.length).toBeGreaterThan(100);
		expect(after).toEqual(before);
	});
});
