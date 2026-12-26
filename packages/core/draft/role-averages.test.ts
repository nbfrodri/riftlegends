import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { max, min } from "../math";
import { averageAttributes, roleAverages } from "./role-averages";

type Attributes = Record<PlayerAttribute, number>;

const attributes = fc.record(
	Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, fc.integer({ min: 0, max: 100 })]),
	) as Record<PlayerAttribute, fc.Arbitrary<number>>,
);
const flat = (value: number, rest: Partial<Attributes> = {}): Attributes => ({
	...(Object.fromEntries(
		PLAYER_ATTRIBUTES.map((key) => [key, value]),
	) as Attributes),
	...rest,
});

describe("averageAttributes (#865)", () => {
	test("each average lies between the group's lowest and highest value", async () => {
		await fc.assert(
			fc.property(fc.array(attributes, { minLength: 1 }), (group) => {
				const average = averageAttributes(group);
				for (const key of PLAYER_ATTRIBUTES) {
					const values = group.map((player) => player[key]);
					expect(Number.isInteger(average[key])).toBe(true);
					expect(average[key]).toBeGreaterThanOrEqual(values.reduce(min));
					expect(average[key]).toBeLessThanOrEqual(values.reduce(max));
				}
			}),
		);
	});

	test("a group of one player gives that player's values", async () => {
		await fc.assert(
			fc.property(attributes, (player) => {
				expect(averageAttributes([player])).toEqual(player);
			}),
		);
	});

	test("does not depend on the order of the group", async () => {
		await fc.assert(
			fc.property(fc.array(attributes, { minLength: 1 }), (group) => {
				expect(averageAttributes([...group].reverse())).toEqual(
					averageAttributes(group),
				);
			}),
		);
	});

	test("rounds half to even, as the core does", () => {
		const average = averageAttributes([
			flat(70, { lanes: 70, farming: 71 }),
			flat(71, { lanes: 71, farming: 72 }),
		]);
		// 70.5 goes to 70 and 71.5 to 72.
		expect(average.lanes).toBe(70);
		expect(average.farming).toBe(72);
	});
});

describe("roleAverages (#865)", () => {
	// A region is named after its top league, as in the competition.
	const teams = [
		{ id: "t1", league: "LCK", region: "LCK" },
		{ id: "geng", league: "LCK", region: "LCK" },
		// A second division of the same region.
		{ id: "t1a", league: "CL", region: "LCK" },
		{ id: "g2", league: "LEC", region: "LEC" },
		// A team outside every league.
		{ id: "free" },
	];
	const mid = (team: string, value: number, sub = false) => ({
		team,
		role: "mid" as Role,
		sub,
		attributes: flat(value),
	});
	const players = [
		mid("t1", 90),
		mid("t1", 60, true),
		mid("geng", 80),
		mid("t1a", 50),
		mid("g2", 70),
		mid("free", 40),
		{ team: "g2", role: "top" as Role, sub: false, attributes: flat(66) },
	];

	test("averages each role by league, region, world and top-league starters", () => {
		const averages = roleAverages(players, teams);
		const of = (role: Role, reference: string, group?: string) =>
			averages.find(
				(entry) =>
					entry.role === role &&
					entry.reference === reference &&
					entry.group === group,
			)?.attributes.lanes;
		// LCK: 90, 60 and 80.
		expect(of("mid", "league", "LCK")).toBe(77);
		expect(of("mid", "league", "CL")).toBe(50);
		// Korea, second division included: 90, 60, 80 and 50.
		expect(of("mid", "region", "LCK")).toBe(70);
		// Everyone: subs and teams outside a league too.
		expect(of("mid", "world")).toBe(65);
		// Starters of teams in a top league: 90, 80, 70 (not the second
		// division, the sub or the free team).
		expect(of("mid", "starters")).toBe(80);
		expect(of("top", "league", "LEC")).toBe(66);
	});

	test("lists the roles in their order, each with its groups by id", () => {
		expect(
			roleAverages(players, teams).map(({ role, reference, group }) =>
				[role, reference, group].filter(Boolean).join(" "),
			),
		).toEqual([
			"top league LEC",
			"top region LEC",
			"top world",
			"top starters",
			"mid league CL",
			"mid league LCK",
			"mid league LEC",
			"mid region LCK",
			"mid region LEC",
			"mid world",
			"mid starters",
		]);
		expect(roleAverages([], teams)).toEqual([]);
	});

	test("a league with one player of the role gives that player's values", async () => {
		await fc.assert(
			fc.property(
				attributes,
				fc.array(attributes),
				fc.constantFrom(...ROLES),
				(alone, others, role) => {
					const averages = roleAverages(
						[
							{ team: "solo", role, sub: false, attributes: alone },
							...others.map((values) => ({
								team: "t1",
								role,
								sub: false,
								attributes: values,
							})),
						],
						[{ id: "solo", league: "SOLO", region: "SOLO" }, ...teams],
					);
					expect(
						averages.find(
							(entry) => entry.reference === "league" && entry.group === "SOLO",
						)?.attributes,
					).toEqual(alone);
				},
			),
		);
	});
});
