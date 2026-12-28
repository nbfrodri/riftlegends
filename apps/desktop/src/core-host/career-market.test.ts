import {
	type CareerFinances,
	contentDatabase,
	marketAppraisal,
	marketClosed,
	marketMoves,
	marketNegotiations,
	marketOpinions,
	marketOutlook,
	marketOverview,
	marketPlayers,
	marketQuote,
	marketStaff,
} from "@rift-legends/contracts";
import { expect, it } from "vitest";
import {
	answersIn,
	marketContent,
} from "../../../../packages/core/career/market.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	forge,
	player,
	restUntilSeries,
	saved,
} from "./career.fixtures";

// Plan 17, N6 (#1617): the market of a career in a real SQLite file, closed
// and reopened by a core that has no packaged content.

const { host, folder } = careerFolder();
const SUB = "shoal-sub";

const stateIn = (id: string) =>
	JSON.parse(saved(folder(), id).state[0].state).market;
const teamIn = (game: Client) =>
	contentDatabase
		.parse(game.query("content.database", {}))
		.players.find(({ id }) => id === SUB)?.team;
const wagesOf = (game: Client) =>
	(game.query("career.finances", {}) as unknown as CareerFinances).wages.parts
		.players;

/** What the market's screens read (#1881), as the host answers it. */
const views = (game: Client) => ({
	overview: marketOverview.parse(game.query("market.overview", {})),
	players: marketPlayers.parse(game.query("market.players", {})),
	staff: marketStaff.parse(game.query("market.staff", {})),
	appraisal: marketAppraisal.parse(
		game.query("market.appraisal", { player: SUB }),
	),
	outlook: marketOutlook.parse(game.query("market.outlook", { player: SUB })),
	opinions: marketOpinions.parse(
		game.query("market.opinions", { player: SUB }),
	),
	quote: marketQuote.parse(
		game.query("market.quote", {
			player: SUB,
			fee: 300_000,
			salary: 30_000,
			years: 1,
		}),
	),
	negotiations: marketNegotiations.parse(game.query("market.negotiations", {})),
	closed: marketClosed.parse(game.query("market.closed", {})),
	moves: marketMoves.parse(game.query("market.moves", {})),
});

function reopen(id: string) {
	const core = host({ packaged: false });
	const game = client(core);
	expect(game.attempt("career.load", { id })).toMatchObject({ ok: true });
	return { core, game };
}

it("#2052: a real career opens with the real years, and its facts are the same bytes", () => {
	const core = host({ real: true });
	const game = client(core);
	const id = careerId(
		game.send("career.create", { ...forge, team: "T1", content: "real" }),
	);
	restUntilSeries(game);
	const day = game.query("season.overview", {}).day as number;
	game.send("season.playDay", { day });
	core.close();
	const { facts, state } = saved(folder(), id);
	expect(facts.length).toBeGreaterThan(1);

	const second = reopen(id);
	const { now } = marketOutlook.parse(
		second.game.query("market.outlook", { player: "Faker" }),
	);
	expect(now).toMatchObject({ seasons: 13, countedSeasons: 5 });
	second.core.close();
	expect(saved(folder(), id)).toMatchObject({ facts, state });
});

it("offers, negotiates over a close, signs, and keeps the player into the next season", () => {
	const core = host({ fictional: marketContent() });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	const wages = wagesOf(game);
	const terms = { player: SUB, fee: 0, salary: 20_000, years: 2 };
	const fee = answersIn(game.send("market.offer", terms)).at(-1)?.ask ?? 0;
	expect(fee).toBeGreaterThan(0);
	const before = views(game);
	expect(before.negotiations).toMatchObject([
		{ player: SUB, status: "your-turn", asks: { by: "club", amount: fee } },
	]);
	core.close();
	expect(stateIn(id).negotiations).toMatchObject([
		{ player: SUB, round: 1, status: "open", asks: { by: "club" } },
	]);

	const second = reopen(id);
	expect(views(second.game)).toEqual(before);
	const asked = answersIn(second.game.send("market.offer", { ...terms, fee }));
	const salary = asked.at(-1)?.ask ?? 0;
	const facts = second.game.send("market.offer", { ...terms, fee, salary });
	expect(facts).toContainEqual(
		expect.objectContaining({ type: "market.transferred", player: SUB, fee }),
	);
	expect(wagesOf(second.game)).toBe(wages + salary);
	second.core.close();
	const kept = stateIn(id);
	expect(kept).toMatchObject({
		negotiations: [{ player: SUB, round: 3, status: "over" }],
		unsettled: [],
		joined: { [SUB]: 2026 },
	});

	const third = reopen(id);
	expect(teamIn(third.game)).toBe("forge");
	const { closed, moves } = views(third.game);
	expect(closed).toMatchObject([{ player: SUB, outcome: "signed", fee }]);
	expect(moves.moves).toMatchObject([
		{ player: SUB, to: "forge", fee, reason: { kind: "yours" } },
	]);
	expect(wagesOf(third.game)).toBe(wages + salary);
	// Another club's price waits for the user when the season ends.
	third.game.send("market.offer", { ...terms, player: "breakwater-sub" });
	const { step, season } = player("forge", 2);
	while (season() === 1) step(third.game);
	third.core.close();
	// The only ones of their position stay a season more. They ask to renew, as
	// the one signed does in his last season.
	const stayed = ["forge-jungle", "forge-mid", "forge-bot", "forge-support"];
	expect(stateIn(id)).toMatchObject({
		negotiations: [],
		unsettled: [],
		joined: kept.joined,
		extended: stayed,
		requests: [
			// So does the one of an AI club, which answers at once (#1763).
			expect.objectContaining({
				player: "shoal-support",
				kind: "renew",
				status: "refused",
			}),
			...[...stayed, SUB].map((id) =>
				expect.objectContaining({ player: id, kind: "renew", status: "open" }),
			),
		],
	});

	const { game: last } = reopen(id);
	expect(teamIn(last)).toBe("forge");
	// The window of the season before is over, with all it left: in the new one
	// only the contracts that ended with that season have moved anybody.
	const { closed: over, moves: since } = views(last);
	expect(over).toEqual([]);
	expect(since.moves).not.toEqual([]);
	// An AI club also tells why it did not renew him (#1763).
	for (const { from, to, reason } of since.moves)
		expect([to, reason.kind]).toEqual([
			null,
			from === "forge" ? "expired" : "letGo",
		]);
	expect(last.query("team.profile", { team: "forge" }).players).toContainEqual(
		expect.objectContaining({ id: SUB }),
	);
	last.send("season.playDay", {
		day: last.query("season.overview", {}).day as number,
	});
});
