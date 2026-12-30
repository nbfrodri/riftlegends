import { describe, expect, it } from "vitest";
import { PLAYER_ATTRIBUTES } from "../draft/player-attributes";
import {
	STAFF_AREAS,
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	staffMember,
	staffPositions,
	staffRole,
} from "../staff";

// Plan 29, C1–C3: the staff catalog, the known roles and the schemas of a
// staff member and of a team's positions.

const attributes = (value: number) =>
	staffMember.shape.attributes.parse(
		Object.fromEntries(STAFF_ATTRIBUTES.map((key) => [key, value])),
	);

const member = {
	id: "kkOma",
	team: "T1",
	name: "kkOma",
	knownRole: { role: "headCoach" },
	attributes: attributes(70),
	nationality: "KR",
	languages: ["ko"],
	birthDate: "1986-03-21",
};

const noPositions = { analysts: [], positionalCoaches: {} };

describe("STAFF_ATTRIBUTES (C1)", () => {
	it("lists five attributes per area in the order of §3", () => {
		expect(STAFF_AREAS).toEqual({
			draft: [
				"metaReading",
				"preparation",
				"poolManagement",
				"creativity",
				"liveReading",
			],
			tactics: [
				"gamePlan",
				"betweenGames",
				"tacticalPauses",
				"macro",
				"lateGame",
			],
			management: [
				"communication",
				"motivation",
				"egoManagement",
				"discipline",
				"languageSkill",
			],
			development: [
				"training",
				"youthDevelopment",
				"roleExpertise",
				"talentSpotting",
				"recovery",
			],
			mentality: [
				"experience",
				"openMindedness",
				"analysis",
				"composure",
				"reputation",
			],
		});
		expect(STAFF_ATTRIBUTES).toEqual(Object.values(STAFF_AREAS).flat());
	});

	it("has 25 keys without repeats", () => {
		expect(new Set(STAFF_ATTRIBUTES).size).toBe(25);
	});

	it("shares only four keys with the player attributes, on purpose", () => {
		const players = new Set<string>(PLAYER_ATTRIBUTES);
		expect(STAFF_ATTRIBUTES.filter((key) => players.has(key))).toEqual([
			"macro",
			"communication",
			"experience",
			"composure",
		]);
	});
});

describe("STAFF_ROLES (C2)", () => {
	it("lists the six posts", () => {
		expect(STAFF_ROLES).toEqual([
			"headCoach",
			"assistantCoach",
			"analyst",
			"positionalCoach",
			"psychologist",
			"sportingDirector",
		]);
	});

	it("allows a director only as an assigned post, once", () => {
		const posts = { ...noPositions, sportingDirector: "bo" };
		expect(staffPositions.parse(posts)).toEqual(posts);
		const twice = { ...posts, headCoach: "bo" };
		expect(staffPositions.safeParse(twice).success).toBe(false);
		const role = { role: "sportingDirector" };
		expect(staffRole.safeParse(role).success).toBe(false);
	});

	it("gives the positional coach a position", () => {
		expect(
			staffRole.parse({ role: "positionalCoach", position: "jungle" }),
		).toEqual({ role: "positionalCoach", position: "jungle" });
		expect(staffRole.parse({ role: "analyst" })).toEqual({ role: "analyst" });
	});

	it("rejects a positional coach without a position", () => {
		expect(staffRole.safeParse({ role: "positionalCoach" }).success).toBe(
			false,
		);
	});

	it("rejects a position on any other role, and unknown roles", () => {
		expect(
			staffRole.safeParse({ role: "headCoach", position: "mid" }).success,
		).toBe(false);
		expect(staffRole.safeParse({ role: "manager" }).success).toBe(false);
	});
});

describe("staffMember (C3)", () => {
	it("takes a person with the 25 attributes, known role and languages", () => {
		expect(staffMember.parse(member)).toEqual(member);
	});

	it("takes estimated marks, and no nationality or birth date", () => {
		const { nationality: _, birthDate: __, ...unknown } = member;
		const estimated = {
			...unknown,
			estimated: ["metaReading", "role", "languages", "birthDate"],
		};
		expect(staffMember.parse(estimated)).toEqual(estimated);
	});

	it.each([
		["above 100", 101],
		["below 0", -1],
		["a decimal", 50.5],
	])("rejects an attribute %s", (_, value) => {
		const wrong = {
			...member,
			attributes: { ...member.attributes, creativity: value },
		};
		expect(staffMember.safeParse(wrong).success).toBe(false);
	});

	it("rejects an extra or a missing attribute", () => {
		const extra = {
			...member,
			attributes: { ...member.attributes, lanes: 50 },
		};
		const { reputation: _, ...short } = member.attributes;
		expect(staffMember.safeParse(extra).success).toBe(false);
		expect(
			staffMember.safeParse({ ...member, attributes: short }).success,
		).toBe(false);
	});

	it("needs at least one language and a known country", () => {
		expect(staffMember.safeParse({ ...member, languages: [] }).success).toBe(
			false,
		);
		expect(
			staffMember.safeParse({ ...member, nationality: "XX" }).success,
		).toBe(false);
	});
});

describe("staffPositions (C3, P5 quotas)", () => {
	const full = {
		headCoach: "a",
		assistantCoach: "b",
		analysts: ["c", "d", "e"],
		positionalCoaches: {
			top: "f",
			jungle: "g",
			mid: "h",
			bot: "i",
			support: "k",
		},
		psychologist: "j",
	};

	it("takes every position filled, and every position empty", () => {
		expect(staffPositions.parse(full)).toEqual(full);
		expect(staffPositions.parse(noPositions)).toEqual(noPositions);
	});

	it("takes at most three analysts", () => {
		const four = { ...full, analysts: ["c", "d", "e", "l"] };
		expect(staffPositions.safeParse(four).success).toBe(false);
	});

	it("rejects a positional coach for an unknown position", () => {
		const wrong = { ...noPositions, positionalCoaches: { carry: "f" } };
		expect(staffPositions.safeParse(wrong).success).toBe(false);
	});

	it.each([
		["head coach and assistant", { ...full, assistantCoach: "a" }],
		["two analyst places", { ...full, analysts: ["c", "c"] }],
		[
			"analyst and positional coach",
			{ ...full, positionalCoaches: { ...full.positionalCoaches, mid: "c" } },
		],
		["psychologist and head coach", { ...full, psychologist: "a" }],
	])("rejects one person in two positions: %s", (_, positions) => {
		expect(staffPositions.safeParse(positions).success).toBe(false);
	});
});
