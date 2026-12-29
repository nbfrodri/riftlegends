import {
	aiContent,
	matchContent,
	SOLOQ_REGIONS,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content/real";
import { nickKey } from "../identity/nick";
import { ladder } from "../soloq/ladder";
import { soloqRegion } from "../soloq/region";
import { regenBatch } from "./regens";
import { realNicks, realRegions } from "./regens-real.fixtures";

// Plan 16, G1–G8 and N1–N6 (#1690), slow group: the first batch of a career
// with the whole real content.

const regions = realRegions();
const real = realNicks();
const { draft, match } = loadRealContent();
const batches = (careerSeed: number, season = 2027) =>
	regions.map((region) =>
		regenBatch({ careerSeed, season, taken: real, ...region }),
	);

describe("the first batch of a real career", () => {
	it("fills the margin of every region: 6 to 23 each, about 96 in all (G1)", () => {
		const sizes = batches(1).map((born) => born.length);
		for (const size of sizes) {
			expect(size).toBeGreaterThanOrEqual(6);
			expect(size).toBeLessThanOrEqual(23);
		}
		const total = sizes.reduce((sum, size) => sum + size, 0);
		expect(total).toBeGreaterThanOrEqual(90);
		expect(total).toBeLessThanOrEqual(102);
	});

	it("is valid content next to the real players", () => {
		const born = batches(1).flat();
		const team = match.teams[0]?.id ?? "";
		const players = born.map(({ player }) => ({ ...player, team }));
		expect(() =>
			aiContent.parse({ ...draft, players: [...draft.players, ...players] }),
		).not.toThrow();
		expect(() =>
			matchContent.parse({
				...match,
				players: [...match.players, ...born.map((regen) => regen.match)],
			}),
		).not.toThrow();
	});

	it("plays its champions worse than the starters of the league (G8)", () => {
		const best = (mastery: readonly { value: number }[]) =>
			mastery.map(({ value }) => value).reduce((a, b) => (a > b ? a : b), 0);
		const middle = (values: number[]) =>
			values.sort((a, b) => a - b)[values.length >> 1] ?? 0;
		const mastery = new Map(match.players.map((row) => [row.id, row.mastery]));
		const leagueOf = new Map(match.teams.map(({ id, league }) => [id, league]));
		for (const [n, born] of batches(1).entries()) {
			const pros = draft.players
				.filter(
					({ team, sub }) =>
						!sub && soloqRegion(leagueOf.get(team)) === SOLOQ_REGIONS[n],
				)
				.map(({ id }) => best(mastery.get(id) ?? []));
			expect(
				middle(born.map((regen) => best(regen.match.mastery))),
			).toBeLessThan(middle(pros));
		}
	});

	it("comes from the countries of each region (N4)", () => {
		for (const [n, born] of batches(1).entries())
			for (const { player } of born)
				expect(soloqRegion(undefined, player.nationality)).toBe(
					SOLOQ_REGIONS[n],
				);
	});

	it("stands in the ladder of its solo queue, unknown until it is found", () => {
		const [born = []] = batches(1);
		const people = born.map(({ player }) => ({
			...player,
			kind: "unknown" as const,
		}));
		const entries = ladder({ seed: 1, region: "KR", week: 0 }, people);
		expect(entries.every(({ kind }) => kind === "unknown")).toBe(true);
	});
});

describe("the nicks of thirty years (N1 and N2)", () => {
	it("never repeat nor match a real one, legends and second divisions included", () => {
		const taken = new Set(real);
		let count = 0;
		for (let season = 2027; season < 2057; season++)
			for (const region of regions)
				for (const { player } of regenBatch({
					careerSeed: 3,
					season,
					taken,
					...region,
				})) {
					const key = nickKey(player.handle);
					expect(taken.has(key)).toBe(false);
					taken.add(key);
					count++;
				}
		expect(count).toBeGreaterThan(2_500);
	});
});
