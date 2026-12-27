import {
	type AiContent,
	ROLES,
	type Role,
	TIERS,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { loadRealContent, packagedDraftContent } from "../content";
import { metaTiers, patchZero } from "./power";
import { tierCounts } from "./tiers";

// Plan 18, M1 and M2: patch 0 is the content, so its tiers are the content's.

type Champions = AiContent["champions"];
type Position = Champions[number]["positions"][number];

const template = packagedDraftContent.champions[0] as Champions[number];

const tiersOfContent = (champions: Champions) =>
	Object.fromEntries(
		ROLES.map((role) => [
			role,
			Object.fromEntries(
				champions.flatMap(({ id, positions }) =>
					positions
						.filter((position) => position.role === role)
						.map(({ tier }) => [id, tier]),
				),
			),
		]),
	);

const tiersAt = (champions: Champions, meta = patchZero(champions)) =>
	Object.fromEntries(
		Object.entries(metaTiers(meta, champions)).map(([role, tiers]) => [
			role,
			Object.fromEntries(tiers),
		]),
	);

const withoutPower = (champions: Champions): Champions =>
	champions.map((champion) => ({
		...champion,
		positions: champion.positions.map(({ role, tier }) => ({ role, tier })),
	}));

const midLaners = (positions: readonly Omit<Position, "role">[]): Champions =>
	positions.map((position, i) => ({
		...template,
		id: `c${i}`,
		positions: [{ role: "mid", ...position }],
	}));

describe("patch zero (M1)", () => {
	const real = loadRealContent().draft.champions;

	it.each([
		["real", real],
		["fictional", packagedDraftContent.champions],
		["real, copied before the power was published", withoutPower(real)],
	])("gives exactly the tiers of the %s content", (_, champions) => {
		expect(patchZero(champions).patch).toBe(0);
		expect(tiersAt(champions)).toEqual(tiersOfContent(champions));
	});

	it("starts from the power the real content publishes", () => {
		const { power } = patchZero(real);
		for (const { id, positions } of real)
			for (const position of positions)
				expect(power[position.role].get(id)).toBe(position.power);
	});

	it("gives the centre of its tier to a champion without published power", () => {
		const champions = midLaners(TIERS.map((tier) => ({ tier })));
		expect([...patchZero(champions).power.mid.values()]).toEqual([
			9850, 9300, 8050, 5850, 3000, 750,
		]);
	});

	it("gives the tiers of any content, whatever its distribution and power", async () => {
		const position = fc.record(
			{
				tier: fc.constantFrom(...TIERS),
				power: fc.integer({ min: 0, max: 10000 }),
			},
			{ requiredKeys: ["tier"] },
		);
		await fc.assert(
			fc.property(fc.array(position, { maxLength: 40 }), (positions) => {
				const champions = midLaners(positions as Omit<Position, "role">[]);
				expect(tiersAt(champions)).toEqual(tiersOfContent(champions));
			}),
		);
	});
});

describe("the tiers of a later patch (M3)", () => {
	const real = loadRealContent().draft.champions;

	it("moves the tiers with the power", () => {
		const { power } = patchZero(real);
		const ids = [...power.mid].sort(([, a], [, b]) => b - a).map(([id]) => id);
		const [best, worst] = [ids[0], ids.at(-1)] as [string, string];
		const swapped = new Map(power.mid)
			.set(best, power.mid.get(worst) ?? 0)
			.set(worst, power.mid.get(best) ?? 0);
		const tiers = metaTiers(
			{ patch: 1, power: { ...power, mid: swapped } },
			real,
		);
		expect(tiers.mid.get(worst)).toBe("S+");
		expect(tiers.mid.get(best)).toBe("D");
	});

	it("keeps the quotas of each role of the real content", async () => {
		await fc.assert(
			fc.property(
				fc.iterator(fc.integer({ min: 0, max: 10000 }), {
					minLength: Number.POSITIVE_INFINITY,
				}),
				(values) => {
					const { power } = patchZero(real);
					const shuffled = (role: Role) =>
						new Map(
							[...power[role].keys()].map((id) => [
								id,
								values.next().value ?? 0,
							]),
						);
					const patched = {
						patch: 1,
						power: {
							top: shuffled("top"),
							jungle: shuffled("jungle"),
							mid: shuffled("mid"),
							bot: shuffled("bot"),
							support: shuffled("support"),
						},
					};
					const tiers = metaTiers(patched, real);
					for (const role of ROLES)
						for (const [tier, count] of tierCounts(power[role].size))
							expect(
								[...tiers[role].values()].filter((t) => t === tier),
							).toHaveLength(count);
				},
			),
			{ numRuns: 25 },
		);
	});
});
