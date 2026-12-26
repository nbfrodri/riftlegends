import type { PlayerContract } from "@rift-legends/contracts";
import { beforeAll, expect, it } from "vitest";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketOf,
	teamOf,
} from "./market.fixtures";
import { termsOf } from "./market-answers";
import { everyone, playerIn } from "./market-people";
import { playMarket } from "./market-rounds";
import { opinionsOf } from "./market-views.fixtures";
import { realMarket } from "./market-years.fixtures";

// Plan 17, U2 (#1620), in the real leagues: the clubs sign people while the
// user thinks, so a figure asked for days ago may no longer be enough.

const USER = "Team Liquid";
type Id = PlayerContract["player"];

const attempt = (game: MarketGame, terms: object) =>
	game.attempt("market.offer", { years: 2, ...terms });

/** Whose club would sell him and who asks the user for more. */
function askMany(game: MarketGame) {
	const opened = game.session();
	return everyone(marketOf(game).season).flatMap(({ id, team }, at) => {
		// One in eight is enough.
		if (at % 8) return [];
		const player = playerIn(marketOf(game), id as Id);
		if (!player || team === USER || team === null) return [];
		const { price } = termsOf(marketOf(game), player);
		const salary = contractIn(game, id)?.salary;
		if (price === null || !salary) return [];
		game.restore(opened);
		attempt(game, { player: id, fee: price, salary });
		const [offer] = careerOf(game).market.negotiations;
		game.restore(opened);
		return offer?.asks?.by === "player" ? [offer] : [];
	});
}

let game: MarketGame;
let offers: ReturnType<typeof askMany>;

beforeAll(() => {
	game = realMarket(7, USER);
	offers = askMany(game);
	change(game, playMarket(careerOf(game), 0, true).career);
});

it("days later, the figure on screen is one he signs for", () => {
	const played = game.session();
	const { career } = played.state;
	if (!career) throw new Error("no career");
	const seen = { signs: 0, dearer: 0 };
	for (const offer of offers) {
		if (!("player" in offer) || teamOf(game, offer.player) !== offer.to)
			continue;
		const market = { ...career.market, negotiations: [offer] };
		game.restore({
			...played,
			state: { ...played.state, career: { ...career, market } },
		});
		const { player, fee } = offer;
		const { own } = opinionsOf(game, player);
		if (own?.met !== "signs") {
			// What he asked for then would not be enough either.
			const done = attempt(game, { player, fee, salary: offer.asks?.amount });
			if (done.ok) expect(teamOf(game, player)).not.toBe(USER);
			continue;
		}
		const salary = own.opinion?.ask;
		if (salary !== offer.asks?.amount) seen.dearer++;
		// Its limits are the quote's to tell.
		if (!attempt(game, { player, fee, salary }).ok) continue;
		expect(teamOf(game, player), player).toBe(USER);
		seen.signs++;
	}
	expect(seen.signs).toBeGreaterThan(3);
	expect(seen.dearer).toBeGreaterThan(0);
});
