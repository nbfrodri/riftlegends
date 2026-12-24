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

// The real content's last season in a saved career's copy (plan 42, C3 and
// H3). Loads and saves the whole real content: slow group (#1781).

/** Created and read back once: the tests only look at it. */
const career = lazy(() => {
	const game = careerCore();
	game.send("career.create", { team: "T1", seed: 9 });
	const { state } = game.session();
	return { created: state.career, read: reread(state).career };
});

describe("last season in the career copy (plan 42, C3 and H3)", () => {
	it("keeps all real cohorts without consulting a later build", () => {
		const expected = {
			year: playerStats.provenance.season,
			players: playerStats.players,
			teams: teamStats.teams,
		};
		expect(loadRealContent().previousSeason).toEqual(expected);
		expect(career().read?.content.previousSeason).toEqual(expected);
	});
});

describe("real honours in the career copy (plan 27, R1)", () => {
	it("keeps them all, without where they come from", () => {
		const { competitions, players } = playerHonours;
		expect(loadRealContent().honours).toEqual({ competitions, players });
		expect(career().read?.content.honours).toEqual({ competitions, players });
	});
});

describe("the contracts of a real career (plan 30, C3; #1613)", () => {
	it("are the opening ones of its six leagues, kept as they were signed", () => {
		const opening = realOpening();
		const teams = new Set(topTeams.map(({ id }) => id));
		const inLeagues = ({ team }: { team: string }) => teams.has(team);
		const expected = openingContracts({
			...opening,
			players: opening.players.filter(inLeagues),
			staff: opening.staff.filter(inLeagues),
			teams: topTeams,
		});
		// Leaguepedia knows when most of them end.
		expect(expected.players.some(({ untilSeason }) => untilSeason > 2026)).toBe(
			true,
		);
		const signed = [...expected.players, ...expected.staff];
		expect(career().created?.contracts).toEqual(signed);
		expect(career().read?.contracts).toEqual(signed);
	});
});
