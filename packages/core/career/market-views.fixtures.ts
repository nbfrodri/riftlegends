import {
	type MarketNegotiations,
	type MarketOpening,
	type MarketOpinions,
	type MarketOutlook,
	type MarketOverview,
	type MarketPlayers,
	type MarketQuote,
	type MarketStaff,
	marketNegotiations,
	marketOpening,
	marketOpinions,
	marketOutlook,
	marketOverview,
	marketPlayers,
	marketQuote,
	marketStaff,
} from "@rift-legends/contracts";
import type { MarketGame } from "./market.fixtures";

// The market's queries, checked against their contracts (#1881): a view with
// one key too many, such as somebody's exact value, does not parse.

export const overviewOf = (game: MarketGame): MarketOverview | null =>
	marketOverview.nullable().parse(game.query("market.overview", {}));

/** The overview of a user with a club. */
export function clubOverview(game: MarketGame): MarketOverview {
	const view = overviewOf(game);
	if (!view) throw new Error("no club");
	return view;
}

export const playersOf = (game: MarketGame): MarketPlayers =>
	marketPlayers.parse(game.query("market.players", {}));

export const playerRow = (game: MarketGame, id: string) =>
	playersOf(game).find(({ player }) => player === id);

export const staffOf = (game: MarketGame): MarketStaff =>
	marketStaff.parse(game.query("market.staff", {}));

export const staffRow = (game: MarketGame, id: string) =>
	staffOf(game).find(({ staff }) => staff === id);

export const quoteOf = (game: MarketGame, offer: object): MarketQuote =>
	marketQuote.parse(game.query("market.quote", offer));

export const negotiationsOf = (game: MarketGame): MarketNegotiations =>
	marketNegotiations.parse(game.query("market.negotiations", {}));

export const opinionsOf = (game: MarketGame, player: string): MarketOpinions =>
	marketOpinions.parse(game.query("market.opinions", { player }));

/** What a player minds, of a user with a club. */
export const outlookOf = (game: MarketGame, player: string): MarketOutlook =>
	marketOutlook.parse(game.query("market.outlook", { player }));

export const openingOf = (
	game: MarketGame,
	player: string,
): MarketOpening | null =>
	marketOpening.nullable().parse(game.query("market.opening", { player }));

/** Someone of the staff and, to hire them, the post offered. */
export interface StaffAsked {
	readonly staff: string;
	readonly post?: object;
}
export const staffOutlookOf = (game: MarketGame, asked: StaffAsked) =>
	marketOutlook.nullable().parse(game.query("market.outlook", asked));

export const staffOpeningOf = (game: MarketGame, asked: StaffAsked) =>
	marketOpening.nullable().parse(game.query("market.opening", asked));

export const staffOpinionsOf = (game: MarketGame, staff: string) =>
	marketOpinions.nullable().parse(game.query("market.opinions", { staff }));
