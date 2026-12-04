import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { openCareer } from "../index";
import { withRebuildingNexusTowers } from "../rules";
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
