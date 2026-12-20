import { describe, expect, it } from "vitest";
import { loadRealContent } from "../content";
import playerStats from "../content/real/player-stats.json";
import teamStats from "../content/real/team-stats.json";
import { careerCore, reread } from "./career.fixtures";

// The real content's last season in a saved career's copy (plan 42, C3 and
// H3). Loads and saves the whole real content: slow group (#1781).

describe("last season in the career copy (plan 42, C3 and H3)", () => {
	it("keeps all real cohorts without consulting a later build", () => {
		const expected = {
			year: playerStats.provenance.season,
			players: playerStats.players,
			teams: teamStats.teams,
		};
		expect(loadRealContent().previousSeason).toEqual(expected);
		const game = careerCore();
		game.send("career.create", { team: "T1", seed: 9 });
		const copy = reread(game.session().state).career?.content.previousSeason;
		expect(copy).toEqual(expected);
	});
});
