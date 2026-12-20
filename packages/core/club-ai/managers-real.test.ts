import { describe, expect, it } from "vitest";
import { careerCore } from "../career/career.fixtures";
import { nickKey } from "../identity/nick";
import { realNickKeys } from "./managers";

// Plan 52, G3 (#1758), slow group: with the whole real content, no AI
// manager has the nick of a real player, staff member or coach, and each
// takes a nationality of its league.

describe("the AI managers of a real career", () => {
	it("never have a real nick, and are from their league", () => {
		const game = careerCore();
		game.send("career.create", {
			team: "Hanwha Life Esports",
			content: "real",
			seed: 21,
		});
		const career = game.session().state.career;
		if (!career) throw new Error("no career");
		const real = realNickKeys(career.content);
		const teams = [...(career.season.season?.graph.teams.values() ?? [])];
		expect(career.managers).toHaveLength(teams.length - 1);
		const leagueOf = new Map(
			teams.map(({ id, competition }) => [id, competition]),
		);
		const players = career.content.content.players;
		for (const manager of career.managers) {
			expect(real.has(nickKey(manager.nick))).toBe(false);
			const league = leagueOf.get(manager.team ?? "");
			const local = players.filter(({ team }) => leagueOf.get(team) === league);
			expect(local.map(({ nationality }) => nationality)).toContain(
				manager.nationality,
			);
		}
	});
});
