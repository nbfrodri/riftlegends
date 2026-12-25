import {
	PLAYER_ATTRIBUTES,
	type PlayerAttribute,
	ROLES,
} from "@rift-legends/contracts";
import { expect, test, vi } from "vitest";
import { developPlayer } from "../players/development";
import { playerMarketValue } from "./value";

vi.mock(import("../players/development"), async (importOriginal) => {
	const original = await importOriginal();
	return { ...original, developPlayer: vi.fn(original.developPlayer) };
});

const PLAYERS = 1500;

test("V9: valuing the whole content projects each player two years, once", () => {
	for (let index = 0; index < PLAYERS; index++) {
		const attributes = Object.fromEntries(
			PLAYER_ATTRIBUTES.map((key, at) => [key, (index * 7 + at * 13) % 101]),
		) as Record<PlayerAttribute, number>;
		playerMarketValue(
			{
				id: `player-${index}`,
				role: ROLES[index % ROLES.length] ?? "mid",
				age: 16 + (index % 20),
				attributes,
				remainders: {},
				level: index % 101,
				league: index % 2 ? "LCK" : "CBLOL",
				form: index % 3 ? { rating: 6000 + (index % 900), median: 6200 } : null,
				titles: { league: index % 2, international: index % 3 ? 0 : 1 },
				awards: { leagueMvp: index % 2, allPro1: 0 },
			},
			42,
		);
	}
	expect(vi.mocked(developPlayer)).toHaveBeenCalledTimes(2 * PLAYERS);
});
