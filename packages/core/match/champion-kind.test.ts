import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content/real";
import {
	assistShareOf,
	CHAMPION_KINDS,
	championKind,
	damageShareOf,
	killFactor,
	PRO_BY_KIND,
} from "./champion-kind";

// Parsed once, when the file loads, so no test pays for it within its
// limit (#1304).
const realContent = loadRealContent();

const champion = (
	damage: "physical" | "magic" | "mixed" | "utility",
	archetypes: string[],
	kit?: string[],
) => ({ damage, archetypes, kit }) as Parameters<typeof championKind>[0];

describe("R1 · the kind of a champion (#326)", () => {
	it("takes the first kind that fits, in a fixed order", () => {
		expect(championKind(champion("utility", ["peel"]))).toBe("enchanter");
		expect(
			championKind(champion("magic", ["tank", "engage"], ["enchanter"])),
		).toBe("enchanter");
		expect(championKind(champion("physical", ["tank", "carry"]))).toBe("tank");
		expect(championKind(champion("physical", ["hypercarry", "engage"]))).toBe(
			"carry",
		);
		expect(championKind(champion("magic", ["engage", "pick"]))).toBe("engage");
		expect(championKind(champion("magic", ["poke"]))).toBe("mage");
		expect(championKind(champion("physical", ["skirmish", "dive"]))).toBe(
			"assassin",
		);
		expect(championKind(undefined)).toBeNull();
	});

	it("gives every real champion a kind", () => {
		const { draft } = realContent;
		for (const c of draft.champions)
			expect(CHAMPION_KINDS).toContain(championKind(c));
	});
});

describe("R1 · pro kill and damage shares by role and kind (#326)", () => {
	it("tanks score less than their role and assassin supports much more", () => {
		expect(killFactor("top", "tank")).toBe(741);
		expect(killFactor("mid", "tank")).toBe(593);
		expect(killFactor("top", "carry")).toBe(1301);
		expect(killFactor("support", "enchanter")).toBe(689);
		expect(killFactor("support", "assassin")).toBe(2395);
	});

	it("a cell with fewer than 100 pro lines, or no kind, keeps the role's mean", () => {
		expect(PRO_BY_KIND.jungle.carry.lines).toBeLessThan(100);
		expect(killFactor("jungle", "carry")).toBe(1000);
		expect(killFactor("bot", "mage")).toBe(1000);
		expect(killFactor("mid", null)).toBe(1000);
		expect(damageShareOf("jungle", "carry")).toBe(1672);
		expect(damageShareOf("support", null)).toBe(790);
	});

	it("keeps the spread of the carry tops around their means (#1255, #1811)", () => {
		const { lines, kill, spread } = PRO_BY_KIND.top.carry;
		expect(lines).toBe(188);
		const [low = 0, high = 0] = spread?.kill ?? [];
		expect(low).toBeLessThan(kill);
		expect(high).toBeGreaterThan(kill);
		const [mean = 0, p10 = 0, p90 = 0] = spread?.participation ?? [];
		expect(p10).toBeLessThan(mean);
		expect(p90).toBeGreaterThan(mean);
		expect(mean).toBeGreaterThan(kill);
	});

	it("a mage support out-damages an enchanter, and tanks deal the least", () => {
		expect(damageShareOf("support", "mage")).toBe(925);
		expect(damageShareOf("support", "enchanter")).toBe(668);
		expect(damageShareOf("top", "tank")).toBe(1853);
		expect(damageShareOf("top", "mage")).toBe(2546);
		for (const role of ROLES)
			for (const kind of CHAMPION_KINDS)
				expect(damageShareOf(role, kind)).toBeGreaterThan(0);
	});
});

describe("K47 · pro assists per team kill by role and kind (#1132)", () => {
	it("tanks assist more than their role and assassins less", () => {
		expect(assistShareOf("mid", "tank")).toBe(5194);
		expect(assistShareOf("jungle", "tank")).toBe(6011);
		expect(assistShareOf("support", "enchanter")).toBe(7422);
		expect(assistShareOf("support", "assassin")).toBe(4820);
		expect(assistShareOf("top", "assassin")).toBe(3023);
	});

	it("a cell with fewer than 100 pro lines, or no kind, keeps the role's mean", () => {
		expect(assistShareOf("jungle", "carry")).toBe(4932);
		expect(assistShareOf("bot", "mage")).toBe(3640);
		expect(assistShareOf("mid", null)).toBe(4010);
		expect(assistShareOf("support", null)).toBe(6885);
		for (const role of ROLES)
			for (const kind of CHAMPION_KINDS)
				expect(assistShareOf(role, kind)).toBeGreaterThan(0);
	});
});
