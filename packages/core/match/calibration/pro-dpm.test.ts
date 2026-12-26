import { ROLES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { ChampionKind } from "../champion-kind";
import { at } from "./band-math";
import { dpmLines, poolDpm, poolKinds, weightedDpm } from "./pro-dpm";

// K47's reference: the pros' lines weighted to the champion kinds a pool of
// real champions draws (#2027; user, 25-12).

const lines = (kind: ChampionKind, count: number, from: number) =>
	Array.from({ length: count }, (_, i) => ({ kind, dpm: from + i }));
const plain = (list: readonly { dpm: number }[]) =>
	[0.1, 0.5, 0.9].map((share) =>
		at(
			list.map((line) => line.dpm),
			share,
		),
	);

describe("K47 · the pros' damage per minute at a pool's champion kinds", () => {
	const tanks = lines("tank", 200, 300);
	const engages = lines("engage", 600, 1000);
	const all = [...tanks, ...engages];

	it("with the pros' own mix gives their plain P10, median and P90", () => {
		expect(weightedDpm(all, ["tank", "engage", "engage", "engage"])).toEqual(
			plain(all),
		);
	});

	it("weights each kind by how often the pool draws it, not by its pro lines", () => {
		expect(weightedDpm(all, ["tank"])).toEqual(plain(tanks));
		expect(weightedDpm(all, ["engage"])).toEqual(plain(engages));
		const [, median] = weightedDpm(all, ["tank", "tank", "tank", "engage"]);
		expect(median).toBeLessThan(500);
	});

	it("a kind with fewer than 100 pro lines is read as its whole role", () => {
		const few = [...all, ...lines("mage", 99, 5000)];
		expect(weightedDpm(few, ["mage"])).toEqual(plain(few));
		const enough = [...all, ...lines("mage", 100, 5000)];
		expect(weightedDpm(enough, ["mage"])).toEqual(
			plain(lines("mage", 100, 5000)),
		);
	});

	it("moves the top down, whose pool draws fewer engages than the pros, and stays near every role", () => {
		const share = (list: readonly (ChampionKind | null)[]) =>
			list.filter((kind) => kind === "engage").length / list.length;
		const pros = dpmLines();
		const pools = poolKinds();
		const pro = pros.top.map((line) => line.kind);
		expect(share(pools.top)).toBeLessThan(share(pro));
		expect(poolDpm().top[1]).toBeLessThan(plain(pros.top)[1] as number);
		for (const role of ROLES)
			plain(pros[role]).forEach((value, i) => {
				const reference = poolDpm()[role][i] as number;
				expect(reference / value, role).toBeGreaterThan(0.95);
				expect(reference / value, role).toBeLessThan(1.05);
			});
	});
});
