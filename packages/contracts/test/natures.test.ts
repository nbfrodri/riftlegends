import { describe, expect, it } from "vitest";
import { aiContent, NATURE_RULES, PLAYER_NATURES, ROLES } from "../index";

// Plan 40, C1, C2 and C5: the ten natures, the roles each exists in and the
// pairs that never go together.

describe("PLAYER_NATURES (C1)", () => {
	it("lists the ten natures once each, in the catalog order of plan 40", () => {
		expect(PLAYER_NATURES).toEqual([
			"star",
			"weakside",
			"aggressive",
			"calculated",
			"playmaker",
			"scaling",
			"protector",
			"teamfighter",
			"specialist",
			"versatile",
		]);
	});

	it("gives each nature its roles as in §3", () => {
		const roles = Object.fromEntries(
			PLAYER_NATURES.map((nature) => [nature, NATURE_RULES[nature].roles]),
		);
		expect(roles).toEqual({
			star: ["top", "jungle", "mid", "bot"],
			weakside: ["top", "jungle", "mid", "bot"],
			aggressive: ["jungle", "mid", "bot", "support"],
			calculated: ["jungle", "mid", "bot", "support"],
			playmaker: ["top", "bot", "support"],
			scaling: ["top", "bot"],
			protector: ["support"],
			teamfighter: [...ROLES],
			specialist: ["top", "mid"],
			versatile: ["top", "mid"],
		});
	});

	it("pairs the opposites both ways, and the teamfighter has none", () => {
		const opposites = Object.fromEntries(
			PLAYER_NATURES.map((nature) => [nature, NATURE_RULES[nature].opposites]),
		);
		expect(opposites).toEqual({
			star: ["weakside"],
			weakside: ["star"],
			aggressive: ["calculated"],
			calculated: ["aggressive"],
			playmaker: ["scaling", "protector"],
			scaling: ["playmaker"],
			protector: ["playmaker"],
			teamfighter: [],
			specialist: ["versatile"],
			versatile: ["specialist"],
		});
	});
});

describe("A player's nature in the content (C2, C3, C5)", () => {
	const champion = {
		id: "azir",
		name: "Azir",
		positions: [{ role: "mid", tier: "S" }],
		damage: "magic",
		archetypes: ["carry"],
		power: "late",
	};
	const player = {
		id: "p1",
		team: "t1",
		role: "mid",
		handle: "Azure",
		level: 90,
		mains: ["azir"],
		secondary: [],
		weak: [],
	};
	const content = (players: readonly object[]) => ({
		champions: [champion],
		matchups: [],
		synergies: [],
		identities: [],
		players,
	});
	const accepts = (role: string, nature: object) =>
		aiContent.safeParse(content([{ ...player, role, nature }])).success;

	it.each([
		["mid", { primary: "star" }],
		["mid", { primary: "aggressive", secondary: "teamfighter" }],
		["support", { primary: "protector", secondary: "calculated" }],
		["top", { primary: "scaling", secondary: "specialist" }],
	])("accepts a %s with %j", (role, nature) => {
		expect(accepts(role, nature)).toBe(true);
	});

	it.each([
		[
			"a primary of a role it does not exist in",
			"support",
			{ primary: "star" },
		],
		[
			"a secondary of a role it does not exist in",
			"top",
			{ primary: "star", secondary: "aggressive" },
		],
		[
			"a secondary opposite to the primary",
			"mid",
			{ primary: "aggressive", secondary: "calculated" },
		],
		[
			"a playmaker support that protects",
			"support",
			{ primary: "protector", secondary: "playmaker" },
		],
		[
			"a secondary equal to the primary",
			"mid",
			{ primary: "star", secondary: "star" },
		],
		["an unknown nature", "mid", { primary: "clutch" }],
		["a nature without a primary", "mid", { secondary: "star" }],
	])("rejects %s", (_, role, nature) => {
		expect(accepts(role, nature)).toBe(false);
	});

	it("marks an estimated nature in `estimated`, as an estimated attribute", () => {
		const estimated = {
			...player,
			nature: { primary: "star" },
			estimated: ["shotcalling", "nature"],
		};
		expect(aiContent.parse(content([estimated])).players[0]?.estimated).toEqual(
			["shotcalling", "nature"],
		);
	});
});
