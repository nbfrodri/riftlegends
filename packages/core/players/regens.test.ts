import { ROLES, SOLOQ_REGIONS } from "@rift-legends/contracts";
import { ageOn } from "@rift-legends/contracts/age";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nickKey, regenNicks } from "../identity/nick";
import { abs, max, min } from "../math/int";
import { agePeak } from "./age";
import { levelAfter } from "./level";
import {
	batchSize,
	meetsLeagueAge,
	type RegenRegion,
	regenBatch,
	regenRoles,
} from "./regens";
import {
	championsOf,
	evenly,
	regenRegion,
	squads,
	takenBy,
} from "./regens.fixtures";

// Plan 16, G1–G8 and N1–N6 (#1690), and plan 50, G2 (#1708). The shares and
// distributions over 10,000 regens are in `regens-sample.test.ts`.

const seeds = fc.integer({ min: 0, max: 0xffffffff });
const seasons = fc.integer({ min: 2027, max: 2099 });
const batch = (
	region: RegenRegion,
	{ careerSeed = 7, season = 2027, taken = new Set<string>() } = {},
) => regenBatch({ careerSeed, season, taken, ...region });

describe("how many are born (G1)", () => {
	it("is what the region lacks to its squads and a quarter more", () => {
		expect(batchSize(90, 90)).toBe(23);
		expect(batchSize(66, 60)).toBe(23);
		expect(batchSize(80, 80)).toBe(20);
	});

	it("is never under six, however full the region", () => {
		expect(batchSize(40, 45)).toBe(6);
		expect(batchSize(40, 400)).toBe(6);
	});

	it("counts the squads and the active players of the region", () => {
		expect(batch(regenRegion())).toHaveLength(12);
		expect(batch(regenRegion("KR", { active: evenly(20) }))).toHaveLength(6);
	});
});

describe("their positions (G2)", () => {
	it("go to the position with the fewest active players", () => {
		const active = { top: 10, jungle: 7, mid: 10, bot: 9, support: 10 };
		const roles = regenRoles(
			{ careerSeed: 1, season: 2027, region: "KR" },
			active,
			4,
		);
		expect([...roles].sort()).toEqual(
			["bot", "jungle", "jungle", "jungle"].sort(),
		);
	});

	it("leave no position two behind another once the holes are filled", async () => {
		const counts = fc.integer({ min: 0, max: 12 });
		await fc.assert(
			fc.property(
				seeds,
				fc.record({
					top: counts,
					jungle: counts,
					mid: counts,
					bot: counts,
					support: counts,
				}),
				(careerSeed, active) => {
					const after = { ...active };
					const roles = regenRoles(
						{ careerSeed, season: 2027, region: "CN" },
						active,
						60,
					);
					for (const role of roles) after[role]++;
					const totals = Object.values(after);
					expect(totals.reduce(max) - totals.reduce(min)).toBeLessThanOrEqual(
						1,
					);
				},
			),
		);
	});

	it("break a tie by the seed", () => {
		const firsts = Array.from({ length: 40 }, (_, careerSeed) =>
			regenRoles({ careerSeed, season: 2027, region: "KR" }, evenly(3), 1),
		).flat();
		expect(new Set(firsts)).toEqual(new Set(ROLES));
	});
});

describe("the same batch from the same seed (G3; plan 50, G2)", () => {
	it("byte by byte, and another one with another seed, season or region", async () => {
		await fc.assert(
			fc.property(seeds, seasons, (careerSeed, season) => {
				const born = JSON.stringify(
					batch(regenRegion(), { careerSeed, season }),
				);
				const other = (region: RegenRegion, when = season, seed = careerSeed) =>
					JSON.stringify(batch(region, { careerSeed: seed, season: when }));
				expect(other(regenRegion())).toBe(born);
				expect(other(regenRegion(), season + 1)).not.toBe(born);
				expect(other(regenRegion(), season, (careerSeed + 1) >>> 0)).not.toBe(
					born,
				);
				expect(other(regenRegion("CN"))).not.toBe(born);
			}),
			{ numRuns: 20 },
		);
	});

	it("whoever has a nick in another region", () => {
		const elsewhere = new Set(regenNicks("CN").map(nickKey));
		expect(batch(regenRegion(), { taken: elsewhere })).toEqual(
			batch(regenRegion()),
		);
	});

	it("each regen on its own: a bigger batch starts with the same ones", () => {
		const few = batch(regenRegion("KR", { active: evenly(9) }));
		const many = batch(regenRegion("KR", { active: evenly(7) }));
		expect(many.length).toBeGreaterThan(few.length);
		// The positions are the batch's: with the same holes, so are the regens.
		expect(many.slice(0, few.length)).toEqual(few);
	});

	it("does not touch what it is given", () => {
		const region = regenRegion();
		const taken = takenBy("someone");
		const before = structuredClone({ region, taken });
		batch(region, { taken });
		expect({ region, taken }).toEqual(before);
	});
});

describe("their age (G4)", () => {
	it("is 16 to 18 when their first season starts", async () => {
		await fc.assert(
			fc.property(seeds, seasons, (careerSeed, season) => {
				for (const { player } of batch(regenRegion(), { careerSeed, season })) {
					const age = ageOn(player.birthDate, `${season}-01-01`);
					expect([16, 17, 18]).toContain(age);
				}
			}),
			{ numRuns: 30 },
		);
	});

	it("keeps them out of a league until its minimum, 17 unless it says another", () => {
		expect(meetsLeagueAge("2010-05-02", "2027-05-01")).toBe(false);
		expect(meetsLeagueAge("2010-05-02", "2027-05-02")).toBe(true);
		expect(meetsLeagueAge("2010-05-02", "2027-05-02", 18)).toBe(false);
		expect(meetsLeagueAge("2009-05-02", "2027-05-02", 18)).toBe(true);
	});
});

describe("their level and potential (G5)", () => {
	it("keep the potential five over the level and under 95, with any league", async () => {
		await fc.assert(
			fc.property(
				seeds,
				fc.integer({ min: 45, max: 95 }),
				(careerSeed, median) => {
					const region = regenRegion("EUW", {
						players: squads(4, median, "FR"),
					});
					for (const { player, potential } of batch(region, { careerSeed })) {
						expect(player.level).toBeGreaterThanOrEqual(40);
						expect(potential).toBeGreaterThanOrEqual(player.level + 5);
						expect(potential).toBeLessThanOrEqual(95);
					}
				},
			),
			{ numRuns: 60 },
		);
	});

	it("leave the substitutes out of the median", () => {
		const region = regenRegion();
		const subs = squads(9, 40, "KR").map((player) => ({
			...player,
			sub: true,
		}));
		const levels = (players: RegenRegion["players"]) =>
			batch({ ...region, players, active: evenly(0) }).map(
				({ player }) => player.level,
			);
		expect(levels([...region.players, ...subs]).slice(0, 40)).toEqual(
			levels(region.players).slice(0, 40),
		);
	});

	it("need a starter of each position to compare with", () => {
		const players = squads(4, 76, "KR").filter(({ role }) => role !== "mid");
		expect(() => batch(regenRegion("KR", { players }))).toThrow(RangeError);
	});
});

describe("their attributes (G6)", () => {
	it("weigh what their level says, next to the starters of their position", async () => {
		const region = regenRegion();
		await fc.assert(
			fc.property(seeds, (careerSeed) => {
				for (const { player, match } of batch(region, { careerSeed })) {
					const starters = region.players.filter(
						({ role }) => role === player.role,
					);
					const [starter] = starters;
					if (!starter) throw new Error("no starter");
					const level = levelAfter(
						player.role,
						76,
						starter.attributes,
						match.attributes,
					);
					expect(abs(level - player.level)).toBeLessThanOrEqual(1);
					for (const value of Object.values(match.attributes)) {
						expect(value).toBeGreaterThanOrEqual(0);
						expect(value).toBeLessThanOrEqual(100);
					}
				}
			}),
			{ numRuns: 40 },
		);
	});
});

describe("how they are (G7)", () => {
	it("take the personality of players of their region", () => {
		const born = [1, 2, 3, 4].flatMap((careerSeed) =>
			batch(regenRegion(), { careerSeed }),
		);
		expect(new Set(born.map(({ player }) => player.personality))).toEqual(
			new Set(["loyal", "ambitious"]),
		);
	});

	it("have an own peak like any player", () => {
		for (const { player } of batch(regenRegion()))
			expect(abs(agePeak(7, player.id))).toBeLessThanOrEqual(2);
	});
});

describe("their champions (G8)", () => {
	const pool = (region: RegenRegion, careerSeed = 7) =>
		batch(region, { careerSeed }).map(({ player, match }) => ({
			player,
			match,
		}));

	it("are one or two mains and two to four more of their position, at 40 to 65", async () => {
		await fc.assert(
			fc.property(seeds, (careerSeed) => {
				for (const { player, match } of pool(regenRegion(), careerSeed)) {
					const { mains, secondary, role } = player;
					expect([1, 2]).toContain(mains.length);
					expect([2, 3, 4]).toContain(secondary.length);
					const played = [...mains, ...secondary];
					expect(new Set(played).size).toBe(played.length);
					for (const id of played) expect(id.startsWith(`${role}-`)).toBe(true);
					expect(match.mastery.map(({ champion }) => champion)).toEqual(played);
					for (const { value } of match.mastery) {
						expect(value).toBeGreaterThanOrEqual(40);
						expect(value).toBeLessThanOrEqual(65);
					}
					const [main = 0] = match.mastery.map(({ value }) => value);
					expect(main).toBeGreaterThan(match.mastery.at(-1)?.value ?? 100);
				}
			}),
			{ numRuns: 40 },
		);
	});

	it("follow the style of the region", () => {
		const liked = ROLES.map((role) => ({
			champion: `${role}-3`,
			role,
			bias: 10_000,
		}));
		const shunned = ROLES.map((role) => ({
			champion: `${role}-4`,
			role,
			bias: -10_000,
		}));
		const region = regenRegion("KR", {
			active: evenly(0),
			style: { champions: [...liked, ...shunned] },
		});
		const played = [1, 2, 3, 4, 5].flatMap((careerSeed) =>
			pool(region, careerSeed).flatMap(({ player }) => [
				...player.mains,
				...player.secondary,
			]),
		);
		const times = (n: number) =>
			played.filter((id) => id.endsWith(`-${n}`)).length;
		expect(times(4)).toBe(0);
		expect(times(3)).toBeGreaterThan(times(5) * 1.3);
	});

	it("are more often the ones of a high tier", () => {
		const champions = championsOf(12).map((champion) => ({
			...champion,
			positions: champion.positions.map(({ role }) => ({
				role,
				tier: champion.id.endsWith("-3") ? ("S+" as const) : ("D" as const),
			})),
		}));
		const born = pool(regenRegion("KR", { champions, active: evenly(0) }));
		const played = born.filter(({ player }) =>
			[...player.mains, ...player.secondary].includes(`${player.role}-3`),
		);
		// Five of twelve in a pool by chance alone: under a half.
		expect(played.length).toBeGreaterThan(born.length * 0.7);
	});

	it("are the ones there are when the position has few", () => {
		for (const { player } of pool(
			regenRegion("KR", { champions: championsOf(2) }),
		)) {
			expect(player.mains.length).toBeGreaterThan(0);
			expect(player.mains.length + player.secondary.length).toBe(2);
		}
	});
});

describe("who they are (N1–N6)", () => {
	it("have a nick of their region that nobody has", () => {
		const free = regenNicks("KR").slice(0, 100);
		const taken = takenBy(...regenNicks("KR").slice(100));
		const nicks = batch(regenRegion("KR", { active: evenly(0) }), {
			taken,
		}).map(({ player }) => player.handle);
		expect(new Set(nicks.map(nickKey)).size).toBe(nicks.length);
		for (const nick of nicks) expect(free).toContain(nick);
	});

	it("carry the nick and no other name (N3), and no club", () => {
		for (const { player } of batch(regenRegion())) {
			expect(player).not.toHaveProperty("name");
			expect(player.team).toBeNull();
		}
	});

	it("are from the region, never an import (N4)", () => {
		const imports = squads(9, 76, "KR");
		const mixed = [...squads(3, 76, "TW"), ...squads(6, 76, "VN"), ...imports];
		const countries = [1, 2, 3].flatMap((careerSeed) =>
			batch(regenRegion("LCP", { players: mixed }), { careerSeed }).map(
				({ player }) => player.nationality,
			),
		);
		expect(new Set(countries)).toEqual(new Set(["TW", "VN"]));
	});

	it("have no nationality where nobody of the region has one", () => {
		for (const { player } of batch(
			regenRegion("BR", { players: squads(4, 70, "KR") }),
		))
			expect(player).not.toHaveProperty("nationality");
	});

	it("are named after their season, region and number (N6)", () => {
		const born = batch(regenRegion("LCP"), { season: 2099 });
		expect(born.map(({ player }) => player.id)).toEqual(
			born.map((_, n) => `regen-2099-LCP-${n + 1}`),
		);
		for (const { player, match } of born) expect(match.id).toBe(player.id);
	});

	it("never share an id between regions", () => {
		const ids = SOLOQ_REGIONS.flatMap((region) =>
			batch(regenRegion(region)).map(({ player }) => player.id),
		);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
