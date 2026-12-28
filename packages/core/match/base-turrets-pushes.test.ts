import { expect, it } from "vitest";
import sieges from "../content/real/pro-base.json";
import { createRng } from "../rng/streams";
import { reach } from "./contests/reach";
import { STRUCTURE_CONTESTS } from "./contests/structures";
import { AT, exposed, seeds } from "./fixtures/exposed-base";

// The pushes of #1848 over whole samples; the rest, in base-turrets.test.ts.

const [push] = STRUCTURE_CONTESTS as [(typeof STRUCTURE_CONTESTS)[number]];

it("a push takes it only in a minute its side goes for it, and goes on to its inhibitor as often as the pros without reach (#1951)", () => {
	const taken = (goes: boolean) =>
		seeds(200)
			.map((seed) => exposed(seed))
			.filter((state) => reach(state, "blue", AT).base === goes)
			.flatMap((state) =>
				// Its own streams for each match, so no two draw alike.
				seeds(20).flatMap((i) =>
					push.resolve(state, createRng(state.context.seed * 100 + i), 5),
				),
			)
			.filter((e) => e.side === "blue");
	const going = taken(true);
	const turrets = going.filter((e) => e.kind === "tower").length;
	const inhibitors = going.filter((e) => e.kind === "inhibitor").length;
	const [followed, all] = sieges.baseWithoutReach.followed as [number, number];
	const pro = followed / all;
	expect(turrets).toBeGreaterThan(100);
	expect(
		(inhibitors / turrets - pro) ** 2,
		`${inhibitors / turrets} against ${pro}`,
	).toBeLessThanOrEqual((16 * pro * (1 - pro)) / turrets);
	expect(taken(false)).toEqual([]);
	// It says why they fell: no baron and no numbers, only open lanes.
	for (const { causes } of going)
		expect(causes).toContainEqual({ key: "openLanes", points: 0 });
});
