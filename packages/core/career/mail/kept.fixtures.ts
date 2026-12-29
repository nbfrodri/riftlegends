import type { PlayerContract } from "@rift-legends/contracts";
import { contractIn, enrich, negotiationOf, offerBy } from "../market.fixtures";
import type { StaffGame } from "../staff-market.fixtures";
import { benchOffer, keptOf } from "./mail.fixtures";

// What the tests of the mail to read do in a career, and its pages (#2122).

export type Told = Record<string, unknown> & { type: string };
export const id = (player: string) => player as PlayerContract["player"];

export const kept = (game: StaffGame) => keptOf(game, game.told);
export const kinds = (game: StaffGame) =>
	kept(game).messages.map(({ kind }) => kind);

export const feeBelowClause = (game: StaffGame) =>
	(contractIn(game, "forge-sub")?.buyout ?? 0) - 1;

/** The fact that starts another season, as the career's own but for its year. */
export const nextSeason = (
	game: StaffGame,
	year: number,
	humanTeam = "forge",
) => ({
	...game.told.find(({ type }) => type === "season.created"),
	type: "season.created",
	year,
	humanTeam,
});

/** An offer of Shoal's for one of the user's. */
export function wanted(game: StaffGame, terms: object = {}) {
	enrich(game, "shoal");
	const facts = offerBy(game, {
		from: "shoal",
		player: id("forge-sub"),
		// Anything more would pay his clause, and nobody would ask the user.
		fee: feeBelowClause(game),
		salary: 900_000,
		years: 2,
		...terms,
	});
	game.told.push(...facts);
	return negotiationOf(game, "forge-sub", "shoal")?.offerId;
}

/** Tells `facts` that no command of the test gives. */
export function tell(game: StaffGame, ...facts: Told[]) {
	const session = game.session();
	const { position } = session;
	game.told.push(
		...facts.map((fact, i) => ({ ...fact, position: position + i })),
	);
	game.restore({ ...session, position: position + facts.length });
}

export const asked = (player: string, kind = "renew", until = 27) => ({
	type: "player.requested",
	player,
	kind,
	until,
	components: [],
});
export const resolved = (player: string, answer: string, kind = "renew") => ({
	type: "player.requestResolved",
	player,
	kind,
	answer,
});

export const received = (team: string) => ({
	type: "career.offerReceived",
	...benchOffer(team, 40),
});
