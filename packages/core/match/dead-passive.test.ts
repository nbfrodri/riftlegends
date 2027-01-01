import { ROLES } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import type { Contest } from "./contests/contest";
import { kill } from "./contests/lane";
import { matchSetup } from "./fixtures/setup";
import { playMinute } from "./loop";
import { createMatch, type MatchState } from "./state";

// Plan 38, #2186. In the pros' timelines nobody earns less than 122 in a
// minute, however long he was dead in it: the ambient gold never stops.
it("a player down a whole minute earns its ambient gold and nothing else", () => {
	const start = createMatch(matchSetup());
	const top = ROLES.indexOf("top");
	const dying: Contest = {
		id: 100,
		due: () => true,
		resolve: () => [
			{
				kind: "fight",
				zone: "baron-pit",
				side: "blue",
				second: 0,
				chance: 5000,
				causes: [],
				gold: { blue: 450, red: 0 },
				kills: [kill(start, "blue", "top", "top", ["mid"])],
			},
		],
	};
	const { state } = playMinute(start, [dying]);
	const { players } = state.red;
	const down: MatchState = {
		...state,
		red: {
			...state.red,
			players: {
				...players,
				top: { ...players.top, respawnAt: 200, idle: [{ from: 0, to: 200 }] },
			},
		},
	};
	const next = playMinute(down, []).state;
	const earned = next.red.paid.map(
		(gold, i) => gold - (down.red.paid[i] as number),
	);
	expect(earned[top]).toBe(122);
	expect(earned[ROLES.indexOf("mid")]).toBeGreaterThan(122);
	expect(next.red.gold - down.red.gold).toBe(
		earned.reduce((sum, gold) => sum + gold, 0),
	);
});
