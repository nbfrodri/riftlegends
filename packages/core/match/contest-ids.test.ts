import { describe, expect, test } from "vitest";
import { CONTEST_IDS } from "../rng/scopes";
import { CONVERSION_ID } from "./contests/conversion";
import { MATCH_CONTESTS } from "./loop";

const registered = Object.values(CONTEST_IDS);

describe("CONTEST_IDS", () => {
	test("numbers are unique and positive integers", () => {
		expect(new Set(registered).size).toBe(registered.length);
		for (const n of registered) {
			expect(Number.isInteger(n) && n > 0 && n <= 0xffffffff).toBe(true);
		}
	});

	test("existing numbers are stable", () => {
		expect(CONTEST_IDS).toEqual({
			laneTop: 1,
			laneMid: 2,
			laneBot: 3,
			gank: 4,
			dragon: 10,
			herald: 11,
			baron: 12,
			elder: 13,
			grub: 14,
			push: 20,
			fight: 30,
			hunt: 40,
			poke: 41,
			dive: 42,
			sidePressure: 43,
			invade: 44,
			fightInitiative: 45,
			conversion: 46,
			roam: 48,
			gankSchedule: 49,
			laneSchedule: 50,
			grubSchedule: 51,
			conversionDelay: 52,
			fightTrade: 53,
			fightOrder: 54,
			firstInhibitor: 55,
			gankTrade: 56,
			nextInhibitor: 57,
			innerTower: 58,
			baseTurret: 59,
			baronChoice: 60,
			chase: 61,
			nexusSiege: 62,
			baseFight: 63,
			platesTop: 64,
			platesMid: 65,
			platesBot: 66,
			closing: 67,
			nexusDefence: 68,
		});
	});

	test("every contest of a game, and each calendar of plan 45, uses its own registered id", () => {
		const used = [
			...MATCH_CONTESTS.map((c) => c.id),
			CONVERSION_ID,
			CONTEST_IDS.fightInitiative,
			CONTEST_IDS.gankSchedule,
			CONTEST_IDS.laneSchedule,
			CONTEST_IDS.grubSchedule,
			CONTEST_IDS.conversionDelay,
			CONTEST_IDS.fightTrade,
			CONTEST_IDS.fightOrder,
			CONTEST_IDS.firstInhibitor,
			CONTEST_IDS.roam,
			CONTEST_IDS.gankTrade,
			CONTEST_IDS.nextInhibitor,
			CONTEST_IDS.innerTower,
			CONTEST_IDS.baseTurret,
			CONTEST_IDS.baronChoice,
			CONTEST_IDS.chase,
			CONTEST_IDS.nexusSiege,
			CONTEST_IDS.baseFight,
			CONTEST_IDS.closing,
			CONTEST_IDS.nexusDefence,
		];
		expect(new Set(used).size).toBe(used.length);
		expect([...used].sort((a, b) => a - b)).toEqual(
			[...registered].sort((a, b) => a - b),
		);
	});
});
