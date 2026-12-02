import type { MatchEvent } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { matchSetup } from "../fixtures/setup";
import { createMatch } from "../state";
import { fightOutcomes } from "./takes";

// K20 counts what the pro pipeline counts (tools/data-pipeline/timelines.ts):
// Riot's `DRAGON` kill includes the elder dragon (#904).
it("K20 · an elder taken after a won fight converts it, as in the pro timelines", () => {
	const state = createMatch(matchSetup());
	const { red } = state.context;
	const event = (kind: MatchEvent["kind"], second: number): MatchEvent => ({
		game: 1,
		minute: 31,
		second,
		kind,
		side: "blue",
		zone: "dragon-pit",
		kills:
			kind === "fight"
				? [
						{ killer: "x", victim: red.players.top, assists: [] },
						{ killer: "x", victim: red.players.mid, assists: [] },
					]
				: [],
		gold: { blue: 0, red: 0 },
		chance: 5000,
		causes: [],
	});
	const { fights } = fightOutcomes({ ...state, winner: "blue" }, [
		event("fight", 0),
		event("elder", 20),
	]);
	expect(fights).toEqual([
		expect.objectContaining({ margin: 2, converted: true }),
	]);
});
