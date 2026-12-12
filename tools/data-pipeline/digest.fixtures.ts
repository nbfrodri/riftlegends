import { emptyPlayers } from "./timeline-players.ts";
import type { GameDigest } from "./timelines.ts";

/** A 2000-second timeline digest with nothing in it but `fields`. */
export const emptyDigest = (fields: Partial<GameDigest> = {}): GameDigest => ({
	end: 2000,
	winner: 100,
	deaths: [],
	kills: [],
	grubs: [],
	turrets: [],
	levels: Array.from({ length: 10 }, () => []),
	objectives: [],
	gold14: null,
	plates: [],
	gold5: [],
	goldEnd: null,
	players: emptyPlayers(),
	...fields,
});
