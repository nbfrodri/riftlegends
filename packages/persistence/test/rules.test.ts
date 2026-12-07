import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { packagedMatchContent } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import { withRebuildingNexusTowers, withTowerGoldByLevel } from "../rules";
import { tempDir } from "./toy";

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
		const db = new DatabaseSync(path);
		db.exec(
			readFileSync(
				join(import.meta.dirname, "fixtures", "schema-v3.sql"),
				"utf8",
			),
		);
		db.close();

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

// The v5 migration (plan 38, #1115): a career saved with one bounty for every
// tower plays with the gold of this build, always: the gold of the structures
// and of the farm is part of the calibration of the whole simulation.

const V4_RULES = {
	...OLD_RULES,
	nexusTowerRespawn: 180,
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

describe("the content copy with the gold of #1115", () => {
	const migrated = () => rulesOf(withTowerGoldByLevel(copy(V4_RULES))).economy;

	it("replaces the one tower bounty with one for each level", () => {
		const economy = migrated();
		expect(economy.tower).toBeUndefined();
		expect(Object.keys(economy.towers)).toEqual([
			"outer",
			"inner",
			"inhibitor",
			"nexus",
		]);
		const { outer, inner, inhibitor, nexus } = economy.towers;
		expect(outer).toBeGreaterThan(nexus);
		expect(nexus).toBeGreaterThan(inner);
		expect(inhibitor).toBe(inner);
	});

	it("sets the farm gold of this build, whatever the copy had", () => {
		expect(migrated().passive).toBeGreaterThan(1230);
		const own = {
			...V4_RULES,
			economy: { ...V4_RULES.economy, passive: 999 },
		};
		expect(rulesOf(withTowerGoldByLevel(copy(own))).economy.passive).toBe(
			migrated().passive,
		);
	});

	it("keeps the rest of the economy and of the rules", () => {
		const { passive: _, tower: __, towers: ___, ...rest } = migrated();
		const { passive: ____, tower: _____, ...kept } = V4_RULES.economy;
		expect(rest).toEqual(kept);
		expect(rulesOf(withTowerGoldByLevel(copy(V4_RULES))).blueSide).toBe(80000);
	});

	it("does nothing to a copy that has it (P2)", () => {
		const once = withTowerGoldByLevel(copy(V4_RULES));
		expect(withTowerGoldByLevel(once)).toBe(once);
	});

	it("leaves a copy without rules as it is", () => {
		const json = JSON.stringify({ content: { players: [] } });
		expect(withTowerGoldByLevel(json)).toBe(json);
	});
});

describe("a saved career of schema v4", () => {
	const open = () => {
		const path = join(dir(), "v4.sqlite");
		const db = new DatabaseSync(path);
		db.exec(
			readFileSync(
				join(import.meta.dirname, "fixtures", "schema-v4.sql"),
				"utf8",
			),
		);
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

	it("keeps the facts it saved, the series it had started included (P3)", () => {
		const { before, after } = open();
		expect(before.length).toBeGreaterThan(100);
		expect(after).toEqual(before);
	});
});
