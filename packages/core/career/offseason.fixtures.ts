import { playToTheEnd } from "./career.fixtures";
import {
	careerOf,
	type MarketGame,
	marketCareer,
	sign,
} from "./market.fixtures";

const closed = new Map<string, ReturnType<MarketGame["session"]>>();

/**
 * Forge's second season as it opens, in November (plan 17, W7). `free` leaves
 * Shoal's substitute without a club; with `asks`, somebody wants to renew.
 */
export function nextOffseason({ free = false, asks = false } = {}) {
	const game = marketCareer({ free });
	const key = `${free}`;
	const session = closed.get(key);
	if (session) game.restore(session);
	else {
		playToTheEnd(game, "forge", () => 100);
		closed.set(key, game.session());
	}
	for (const contract of careerOf(game).contracts)
		if ("player" in contract)
			sign(game, contract.player, { untilSeason: asks ? 2027 : 2030 });
	game.send("career.nextSeason", {});
	return game;
}
