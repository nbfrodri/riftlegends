import type { Role } from "@rift-legends/contracts";
import { describe, expect, test } from "vitest";
import { activeKeys, inRange, playsRole } from "../src/renderer/filters";

// #662: the filter helpers shared by the Market and the Database.

describe("inRange", () => {
	test("includes both ends and leaves a missing end open", () => {
		expect(inRange(5, { min: 5, max: 7 })).toBe(true);
		expect(inRange(7, { min: 5, max: 7 })).toBe(true);
		expect(inRange(4, { min: 5 })).toBe(false);
		expect(inRange(8, { max: 7 })).toBe(false);
		expect(inRange(-100, {})).toBe(true);
	});
});

describe("activeKeys", () => {
	const empty = {
		roles: [] as Role[],
		secondaryRoles: false,
		rating: {},
		team: null as string | null,
	};

	test("lists the filters in use in the order of the empty filters", () => {
		expect(
			activeKeys(empty, {
				team: "t1",
				rating: { max: 80 },
				secondaryRoles: false,
				roles: ["mid"],
			}),
		).toEqual(["roles", "rating", "team"]);
	});

	test("an empty list, an open range and null are not in use", () => {
		expect(
			activeKeys(empty, {
				...empty,
				rating: { min: undefined },
			}),
		).toEqual([]);
	});

	test("the secondary positions are in use only with a position chosen", () => {
		const filters = { ...empty, secondaryRoles: true };
		expect(activeKeys(empty, filters)).toEqual([]);
		expect(activeKeys(empty, { ...filters, roles: ["bot"] })).toEqual([
			"roles",
			"secondaryRoles",
		]);
	});
});

describe("playsRole (plan 50, U3)", () => {
	const mid = (mastery: number) => ({
		role: "mid" as const,
		positions: [
			{ role: "mid" as const, mastery: 100 },
			{ role: "bot" as const, mastery },
		],
	});
	const plays = (
		player: Parameters<typeof playsRole>[0],
		roles: readonly Role[],
		secondaryRoles: boolean,
	) => playsRole(player, new Set(roles), secondaryRoles);

	test("without the option only the main position counts", () => {
		expect(plays(mid(100), ["bot"], false)).toBe(false);
		expect(plays(mid(100), ["mid"], false)).toBe(true);
	});

	test("with the option, mastery 60 or more in a chosen position is enough", () => {
		expect(plays(mid(60), ["bot"], true)).toBe(true);
		expect(plays(mid(59), ["bot"], true)).toBe(false);
		expect(plays(mid(100), ["top"], true)).toBe(false);
		expect(plays(mid(0), ["mid"], true)).toBe(true);
	});

	test("no position chosen means every position", () => {
		expect(plays(mid(0), [], false)).toBe(true);
		expect(plays(mid(0), [], true)).toBe(true);
	});
});
