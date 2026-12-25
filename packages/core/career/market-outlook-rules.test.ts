import { marketOutlook, type PlayerContract } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import {
	careerOf,
	contractIn,
	enrich,
	type MarketGame,
	marketCareer,
	marketOf,
	negotiationOf,
	offerBy,
	onDay,
	sign,
} from "./market.fixtures";
import { leagueOf, playerIn } from "./market-people";
import { startAbroad } from "./market-players.fixtures";

// The contract tab (plan 17, F2 and F3; #1885) says of each action what its
// command would, with the rules of the AI market: nobody is left without a
// position (#1742) nor with an import too many (D6). Each club has two tops
// and one of the rest, and the window closes on day 4.

const CLOSES = 4;
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer({ answers: true });
	enrich(game, "forge", "shoal", "breakwater", "sunspoke");
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const outlookOf = (player: string) =>
	marketOutlook.parse(game.query("market.outlook", { player }));
const release = (...ids: string[]) =>
	game.move(
		...ids.map((player) => ({
			type: "contract.released",
			player,
			team: player.slice(0, player.indexOf("-")),
		})),
	);
const onlyOne = (role: string, team: string | null = "shoal") => ({
	code: "roster-minimum",
	params: { role, ...(team && { team }) },
});
const tooMany = {
	code: "league-rule",
	params: { rule: "importSlots", by: 1 },
};

/** What each command answers, leaving the career as it was. */
function answersTo(player: string) {
	const { minimumSalary: salary } = leagueFinances(
		leagueOf(marketOf(game), "forge"),
	);
	const before = game.session();
	const attempt = (kind: string, payload: object) => {
		const answer = game.attempt(kind, { player, ...payload });
		game.restore(before);
		return answer.ok ? null : answer.error;
	};
	const offer = (fee: number) =>
		attempt("market.offer", { fee, salary, years: 3 });
	const buyout = contractIn(game, player)?.buyout;
	const { team } =
		playerIn(marketOf(game), player as PlayerContract["player"]) ?? {};
	return team === "forge"
		? { renew: offer(0), release: attempt("contract.release", {}) }
		: {
				offer: offer(0),
				...(buyout != null && { clause: offer(buyout) }),
			};
}

/** The refusals on the tab, once they match those of the commands. */
function refusalsOf(player: string) {
	const { actions } = outlookOf(player);
	const answers = answersTo(player);
	const told = Object.fromEntries(
		Object.keys(answers).map((key) => [
			key,
			actions[key as keyof typeof actions]?.refusal,
		]),
	);
	expect(told).toEqual(answers);
	return { ...told, sell: actions.sell?.refusal };
}

describe("whoever is the only one of a position", () => {
	it("is not for sale on the last day, by offer nor by clause", () => {
		onDay(game, CLOSES);
		sign(game, "shoal-mid", { buyout: 1_000 });
		expect(refusalsOf("shoal-mid")).toMatchObject({
			offer: onlyOne("mid"),
			clause: onlyOne("mid"),
		});
		expect(refusalsOf("shoal-sub")).toMatchObject({ offer: null });
	});

	it("nor is the user's, as whoever offers finds", () => {
		onDay(game, CLOSES);
		expect(refusalsOf("forge-mid").sell).toEqual(onlyOne("mid", "forge"));
		expect(() =>
			offerBy(game, {
				from: "shoal",
				player: "forge-mid" as PlayerContract["player"],
				fee: 1_000,
				salary: 900_000,
				years: 2,
			}),
		).toThrow("roster-minimum");
		expect(refusalsOf("forge-top").sell).toBeNull();
	});

	it("can go while his club has time and someone to sign", () => {
		release("shoal-sub");
		expect(refusalsOf("shoal-top")).toMatchObject({ offer: null });
		onDay(game, CLOSES);
		expect(refusalsOf("shoal-top")).toMatchObject({ offer: onlyOne("top") });
	});

	it("nor does a free agent sign if the others would be too few", () => {
		release("shoal-sub");
		expect(refusalsOf("shoal-sub")).toMatchObject({ offer: null });
		const gone = (player: string, from: string) => ({
			type: "market.transferred",
			player,
			from,
			to: "nightjar",
			fee: 0,
		});
		game.move(
			gone("shoal-top", "shoal"),
			gone("breakwater-sub", "breakwater"),
			gone("sunspoke-sub", "sunspoke"),
		);
		expect(refusalsOf("shoal-sub")).toMatchObject({
			offer: onlyOne("top", null),
		});
	});
});

describe("the import slots", () => {
	it("refuse a third import who would start, and say he takes one", () => {
		release("shoal-top", "forge-top", "forge-sub");
		startAbroad(game, "forge-mid", "forge-bot", "shoal-top");
		expect(refusalsOf("shoal-top")).toMatchObject({ offer: tooMany });
		expect(outlookOf("shoal-top").importSlot).toBe("takes");
	});

	it("are not for a substitute", () => {
		release("shoal-top");
		startAbroad(game, "forge-mid", "forge-bot", "shoal-top");
		expect(refusalsOf("shoal-top")).toMatchObject({ offer: null });
		expect(outlookOf("shoal-top").importSlot).toBeNull();
	});

	it("are enough for whoever starts instead of another import", () => {
		release("forge-top", "forge-sub");
		game.move({
			type: "market.transferred",
			player: "sunspoke-top",
			from: "sunspoke",
			to: "forge",
			fee: 0,
		});
		startAbroad(game, "sunspoke-top", "forge-bot", "shoal-top");
		expect(outlookOf("shoal-top").importSlot).toBe("replaces");
		expect(refusalsOf("shoal-top")).toMatchObject({ offer: null });
		expect(outlookOf("sunspoke-top").importSlot).toBe("takes");
	});

	it("keep a starter whose place would go to a third", () => {
		startAbroad(game, "forge-mid", "forge-bot", "forge-sub");
		expect(refusalsOf("forge-top")).toMatchObject({
			release: tooMany,
			sell: tooMany,
		});
		sign(game, "forge-top", { buyout: 900_000 });
		offerBy(game, {
			from: "shoal",
			player: "forge-top" as PlayerContract["player"],
			fee: 500_000,
			salary: 900_000,
			years: 2,
		});
		const { offerId } = negotiationOf(game, "forge-top", "shoal") ?? {};
		expect(game.attempt("market.answer", { offerId, answer: "sell" })).toEqual({
			ok: false,
			error: tooMany,
		});
	});

	it("give way to a renewal", () => {
		startAbroad(game, "forge-mid", "forge-bot", "forge-support");
		expect(refusalsOf("forge-mid")).toMatchObject({ renew: null });
	});
});

it("and every player of the league, on each day of its window", () => {
	const ids = careerOf(game).content.content.players.flatMap(({ id }) =>
		contractIn(game, id) ? [id] : [],
	);
	expect(ids.length).toBeGreaterThan(20);
	for (const day of [0, CLOSES, CLOSES + 1]) {
		onDay(game, day);
		for (const id of ids) refusalsOf(id);
	}
});
