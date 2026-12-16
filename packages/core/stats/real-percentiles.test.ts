import type { PlayerStatKey } from "@rift-legends/contracts";
import { MIN_GAMES } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import playerStats from "../content/real/player-stats.json";
import { type PlayerSums, playerStatLines } from "./lines";

// #1634: with last season's real LCK figures, Faker had percentile 0 in KP %
// and DTH %. Leaguepedia's sums give him the lowest kill participation and
// the highest share of his team's deaths of the 12 LCK mids with 8 games or
// more (gol.gg agrees: 56.3 % KP in Rounds 1-2, last of the mids), so 0 is
// his rank, not a bug.

const players = playerStats.players as PlayerSums[];
const lines = playerStatLines(players);
const lckMids = lines.filter(
	({ league, role }) => league === "LCK" && role === "mid",
);
const faker = lckMids.find(({ player }) => player === "Faker");

/** The figures of `stat` of the cohort's players with a percentile. */
const ranked = (stat: PlayerStatKey) =>
	lckMids.flatMap(({ player, stats }) => {
		const { value, percentile } = stats[stat];
		return value === null || percentile === null
			? []
			: [{ player, value, percentile }];
	});

describe("last season's LCK mids (#1634)", () => {
	it("Faker's sums give him KP 59.18 % and DTH 21.56 % over 109 games", () => {
		expect(playerStats.provenance.season).toBe(2026);
		expect(faker?.games).toBe(109);
		expect(faker?.stats.killParticipation).toMatchObject({
			value: 5918,
			sample: 109,
			percentile: 0,
			cohort: 12,
		});
		expect(faker?.stats.deathShare).toMatchObject({
			value: 2156,
			sample: 109,
			percentile: 0,
			cohort: 12,
		});
	});

	it("ranks every mid with 8 games or more", () => {
		expect(lckMids.filter(({ games }) => games >= MIN_GAMES)).toHaveLength(12);
	});

	it("gives 0 to the lowest KP and 100 to the highest", () => {
		const kp = ranked("killParticipation").sort((a, b) => a.value - b.value);
		expect(kp[0]).toMatchObject({ player: "Faker", percentile: 0 });
		expect(kp.at(-1)?.percentile).toBe(100);
	});

	it("gives 0 to the highest DTH % and 100 to the lowest, as less is better", () => {
		const deaths = ranked("deathShare").sort((a, b) => a.value - b.value);
		expect(deaths[0]?.percentile).toBe(100);
		expect(deaths.at(-1)).toMatchObject({ player: "Faker", percentile: 0 });
	});

	it("keeps the order of the figures in the percentiles", () => {
		for (const [stat, sign] of [
			["killParticipation", 1],
			["deathShare", -1],
		] as const) {
			const sorted = ranked(stat).sort((a, b) => sign * (a.value - b.value));
			const shown = sorted.map(({ percentile }) => percentile);
			expect(shown).toEqual([...shown].sort((a, b) => a - b));
		}
	});
});
