import {
	AGE_GROUPS,
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { currentVersion, type PastVersion } from "./current-version";
import { developPlayer } from "./development";

const flat = (value: number) =>
	Object.fromEntries(PLAYER_ATTRIBUTES.map((key) => [key, value])) as Record<
		PlayerAttribute,
		number
	>;

const past = (overrides: Partial<PastVersion> = {}): PastVersion => ({
	role: "mid",
	birthDate: "1996-05-07",
	peak: 0,
	attributes: flat(70),
	level: 70,
	year: 2020,
	lastYear: 2020,
	...overrides,
});

/** The attributes a year without a team costs, on top of the age (plan 16, L3). */
const teamPlay = [
	"communication",
	"teamwork",
	"shotcalling",
	"objectiveControl",
] as const;

const pastArb: fc.Arbitrary<PastVersion> = fc
	.record({
		role: fc.constantFrom<Role>(...ROLES),
		birth: fc.integer({ min: 1985, max: 2004 }),
		peak: fc.integer({ min: -2, max: 2 }),
		value: fc.integer({ min: 40, max: 97 }),
		level: fc.integer({ min: 40, max: 94 }),
		year: fc.integer({ min: 2014, max: 2026 }),
		played: fc.integer({ min: 0, max: 4 }),
	})
	.map(({ birth, value, played, ...rest }) => ({
		...rest,
		birthDate: String(birth),
		attributes: flat(value),
		lastYear: rest.year + played,
	}));

describe("a past version brought to a season (plan 53, C2 and R4)", () => {
	test("a version of this season does not age", () => {
		const player = past({ year: 2026, lastYear: 2026 });
		expect(currentVersion(player, 2026)).toMatchObject({
			attributes: player.attributes,
			level: 70,
		});
	});

	test("a year with games ages like anybody's", () => {
		const player = past({ year: 2025, lastYear: 2026 });
		const year = developPlayer({
			...player,
			age: 29,
			remainders: {},
			trained: 0,
		});
		expect(currentVersion(player, 2026)).toEqual({
			attributes: year.attributes,
			remainders: year.remainders,
			level: year.level,
		});
	});

	test("the year after the last games still ages as a played one", () => {
		const played = currentVersion(past({ year: 2025, lastYear: 2025 }), 2026);
		const active = currentVersion(past({ year: 2025, lastYear: 2026 }), 2026);
		expect(played).toEqual(active);
	});

	test("a year without a team costs a point of team play with a mean work ethic", () => {
		// At 37 neither curve of these attributes rises, so only the point is left.
		const veteran = { birthDate: "1988", year: 2024, lastYear: 2024 };
		const idle = currentVersion(past(veteran), 2026).attributes;
		const active = currentVersion(past({ ...veteran, lastYear: 2026 }), 2026);
		for (const key of teamPlay)
			expect(active.attributes[key] - idle[key]).toBe(1);
	});

	test("solo queue keeps part of the hands", () => {
		const idle = currentVersion(past(), 2026).attributes;
		const active = currentVersion(past({ lastYear: 2026 }), 2026).attributes;
		for (const key of AGE_GROUPS.mechanics)
			expect(idle[key]).toBeGreaterThan(active[key]);
	});

	test("property: years without a team never help team play, and every value stays in range", async () => {
		await fc.assert(
			fc.property(pastArb, fc.integer({ min: 0, max: 8 }), (player, years) => {
				const season = player.lastYear + years;
				const idle = currentVersion(player, season);
				const active = currentVersion({ ...player, lastYear: season }, season);
				for (const key of teamPlay)
					expect(idle.attributes[key]).toBeLessThanOrEqual(
						active.attributes[key],
					);
				for (const key of PLAYER_ATTRIBUTES) {
					expect(idle.attributes[key]).toBeGreaterThanOrEqual(0);
					expect(idle.attributes[key]).toBeLessThanOrEqual(100);
				}
			}),
		);
	});

	test("somebody young stops improving after the year that follows the last games", () => {
		const young = past({ birthDate: "2001", year: 2020, lastYear: 2020 });
		const following = currentVersion(young, 2021);
		expect(following.level).toBeGreaterThan(young.level);
		const today = currentVersion(young, 2026);
		for (const key of PLAYER_ATTRIBUTES)
			expect(today.attributes[key]).toBeLessThanOrEqual(
				following.attributes[key],
			);
	});

	test("property: nothing rises in a year without competing, and the falls of the age stay", async () => {
		await fc.assert(
			fc.property(pastArb, fc.integer({ min: 2, max: 8 }), (player, years) => {
				const season = player.lastYear + years;
				const before = currentVersion(player, season - 1);
				const after = currentVersion(player, season);
				const { attributes: aged } = developPlayer({
					...player,
					...before,
					age: season - Number(player.birthDate),
					trained: 0,
				});
				expect(after.level).toBeLessThanOrEqual(before.level);
				for (const key of PLAYER_ATTRIBUTES) {
					expect(after.attributes[key]).toBeLessThanOrEqual(
						before.attributes[key],
					);
					if (
						aged[key] < before.attributes[key] &&
						!AGE_GROUPS.mechanics.some((hand) => hand === key)
					)
						expect(after.attributes[key]).toBeLessThanOrEqual(aged[key]);
				}
			}),
		);
	});

	test("without a birth date there is no version to bring", () => {
		expect(() => currentVersion(past({ birthDate: "" }), 2026)).toThrow(
			/birth date/,
		);
	});
});
