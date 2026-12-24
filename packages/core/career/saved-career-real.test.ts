import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content";
import playerHonours from "../content/real/player-honours.json";
import playerStats from "../content/real/player-stats.json";
import teamStats from "../content/real/team-stats.json";
import topTeams from "../content/real/teams.json";
import { openingContracts } from "../market/opening-contracts";
import { realOpening } from "../market/opening-contracts.fixtures";
import { lazy } from "../test/lazy";
import { careerCore, reread } from "./career.fixtures";
import { careerRecord } from "./player-record";

// What a real career keeps of the packaged content, in the order it happens:
// loaded, created and read back. Each step is done once for the file, by the
// first test that asks for it. Loads and saves the whole real content: slow
// group (#1781).

const created = lazy(() => {
	const game = careerCore();
	game.send("career.create", { team: "T1", seed: 9 });
	return game.session().state;
});
const readBack = lazy(() => reread(created()).career);

/** Plan 42, C3 and H3. */
const previousSeason = {
	year: playerStats.provenance.season,
	players: playerStats.players,
	teams: teamStats.teams,
};
/** Plan 27, R1: without where they come from. */
const honours = {
	competitions: playerHonours.competitions,
	players: playerHonours.players,
};
/** Plan 30, C3 (#1613): the opening ones of its six leagues. */
const contracts = lazy(() => {
	const opening = realOpening();
	const teams = new Set(topTeams.map(({ id }) => id));
	const inLeagues = ({ team }: { team: string }) => teams.has(team);
	return openingContracts({
		...opening,
		players: opening.players.filter(inLeagues),
		staff: opening.staff.filter(inLeagues),
		teams: topTeams,
	});
});

it("the packaged content has the whole last season and the real honours", () => {
	const content = loadRealContent();
	expect(content.previousSeason).toEqual(previousSeason);
	expect(content.honours).toEqual(honours);
});

it("a career starts with the opening contracts, as they were signed", () => {
	const { players, staff } = contracts();
	// Leaguepedia knows when most of them end.
	expect(players.some(({ untilSeason }) => untilSeason > 2026)).toBe(true);
	expect(created().career?.contracts).toEqual([...players, ...staff]);
});

// `reread` has no packaged content: only the career's copy can answer.
describe("the career read back, without consulting a later build", () => {
	it("keeps the whole last season", () => {
		expect(readBack()?.content.previousSeason).toEqual(previousSeason);
	});

	it("keeps all the real honours", () => {
		expect(readBack()?.content.honours).toEqual(honours);
	});

	it("counts the real honours up to the year before it starts (plan 27, D4)", () => {
		const career = readBack();
		if (!career) throw new Error("No career");
		const rows = {
			honours: [],
			placings: [],
			rosters: [],
			players: [],
			teams: [],
		};
		const real = careerRecord(career, "Faker", rows)?.real;
		expect(real?.starterYears.at(-1)).toBe(2025);
		expect(
			playerHonours.players
				.find(({ player }) => player === "Faker")
				?.starterYears.at(-1),
		).toBe(2026);
	});

	it("keeps the contracts", () => {
		const { players, staff } = contracts();
		expect(readBack()?.contracts).toEqual([...players, ...staff]);
	});
});
