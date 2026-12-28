import {
	natureProblem,
	PLAYER_ATTRIBUTES,
	ROLES,
	type Role,
} from "@rift-legends/contracts";
import { levelWeight } from "@rift-legends/contracts/player-level";
import { describe, expect, it } from "vitest";
import { max, min } from "../math/int";
import { regenBatch } from "./regens";
import { percentile, regenRegion, squads } from "./regens.fixtures";

// Plan 16, G5–G7, and plan 50, G1 (#1708): the distributions over 10,000 regens
// of a league whose starters have a median of 76.

const MEDIAN = 76;
const region = regenRegion("KR", { players: squads(160, MEDIAN, "KR") });
const born = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((careerSeed) =>
	regenBatch({
		careerSeed,
		season: 2027,
		taken: new Set(),
		...region,
		active: { top: 0, jungle: 0, mid: 0, bot: 0, support: 0 },
	}),
);
const share = (count: number, of: number) => (count * 100) / of;
const within = (value: number, target: number, margin: number) => {
	expect(value).toBeGreaterThanOrEqual(target - margin);
	expect(value).toBeLessThanOrEqual(target + margin);
};

it("samples 10,000 regens", () => {
	expect(born).toHaveLength(10_000);
});

describe("level at birth and potential (G5)", () => {
	it.each([
		[50, -18],
		[90, -10],
		[99, -4],
	])("level: P%i is the median of the league %i", (at, gap) => {
		within(
			percentile(
				born.map(({ player }) => player.level),
				at,
			),
			MEDIAN + gap,
			1,
		);
	});

	it.each([
		[50, -4],
		[90, 4],
		[99, 12],
	])("potential: P%i is the median of the league %i", (at, gap) => {
		within(
			percentile(
				born.map(({ potential }) => potential),
				at,
			),
			MEDIAN + gap,
			1,
		);
	});
});

describe("attributes of their position (G6)", () => {
	it.each(ROLES)("%s: the key ones over the rest", (role) => {
		const mean = (key: boolean) => {
			const values = born
				.filter(({ player }) => player.role === role)
				.flatMap(({ match }) =>
					PLAYER_ATTRIBUTES.filter(
						(name) => levelWeight(role, name) > 1 === key,
					).map((name) => match.attributes[name]),
				);
			return values.reduce((sum, value) => sum + value, 0) / values.length;
		};
		expect(mean(true) - mean(false)).toBeGreaterThan(2);
	});
});

describe("natures (G7; plan 40)", () => {
	const natures = born.flatMap(({ player }) =>
		player.nature ? [{ role: player.role, ...player.nature }] : [],
	);

	it("are always allowed, with a secondary in one of five", () => {
		expect(natures).toHaveLength(born.length);
		for (const { role, primary, secondary } of natures)
			expect(natureProblem(role, primary, secondary)).toBeUndefined();
		within(
			share(natures.filter(({ secondary }) => secondary).length, born.length),
			20,
			1.5,
		);
	});

	it.each([
		["top", "teamfighter", 17, 72],
		["jungle", "calculated", 21, 69],
		["mid", "weakside", 1, 75],
		["bot", "aggressive", 17, 70],
		["support", "protector", 9, 75],
	] as const)("a %s is a %s as often as the pros", (role, nature, pros, of) => {
		const peers = natures.filter((row) => row.role === role);
		const count = peers.filter(({ primary }) => primary === nature).length;
		within(share(count, peers.length), share(pros, of), 3);
	});

	it("lean on the attributes: aggressive ones position themselves worse", () => {
		const positioning = (nature: string) => {
			const values = born
				.filter(({ player }) => player.nature?.primary === nature)
				.map(
					({ player, match }) => match.attributes.positioning - player.level,
				);
			return values.reduce((sum, value) => sum + value, 0) / values.length;
		};
		expect(positioning("aggressive")).toBeLessThan(
			positioning("calculated") - 0.5,
		);
	});
});

describe("secondary positions (plan 50, G1)", () => {
	const second = born.flatMap(({ player }) =>
		(player.roles ?? []).map(({ role, mastery }) => ({
			main: player.role,
			role,
			mastery,
		})),
	);
	const partners = (main: Role) => {
		const roles = second.filter((row) => row.main === main);
		return (role: Role) =>
			share(roles.filter((row) => row.role === role).length, roles.length);
	};

	it("are one, at 40 to 60, in one of ten", () => {
		within(share(second.length, born.length), 10, 1);
		expect(born.every(({ player }) => (player.roles ?? []).length <= 1)).toBe(
			true,
		);
		const masteries = second.map(({ mastery }) => mastery);
		expect([masteries.reduce(min), masteries.reduce(max)]).toEqual([40, 60]);
	});

	it("follow the pairs of the pros, never a jungler and an ADC", () => {
		// Support: ADC 10, jungle 6, mid 4 and top 3 of 23 pros (plan 50, §3).
		const support = partners("support");
		within(support("bot"), share(10, 23), 10);
		within(support("jungle"), share(6, 23), 10);
		within(partners("top")("mid"), share(17, 25), 10);
		within(partners("mid")("top"), share(17, 30), 10);
		expect(partners("jungle")("bot")).toBe(0);
		expect(partners("bot")("jungle")).toBe(0);
	});
});
