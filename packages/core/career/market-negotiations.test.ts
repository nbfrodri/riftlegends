import { beforeEach, describe, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketOf,
	offerBy,
	playDay,
	sign,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { negotiationsOf } from "./market-views.fixtures";
import { agree, closeWindows, staffMarket } from "./staff-market.fixtures";

// Plan 17, market screen (#1881): the offers of the user's club, by who has to
// answer. #1887 shows them.

const SUB = "shoal-sub";
const low = { player: SUB, fee: 0, salary: 20_000, years: 2 };
const windowsOf = (game: MarketGame) => seasonWindows(marketOf(game).season);
const closing = (game: MarketGame) => windowsOf(game)[0]?.closeDay;

/** Offers what they ask for, until nobody asks for more. */
function insist(game: MarketGame, offer: typeof low) {
	const { ask, by } = answersIn(game.send("market.offer", offer)).at(-1) ?? {};
	if (ask === undefined) return;
	insist(game, { ...offer, [by === "club" ? "fee" : "salary"]: ask });
}
/** The first day the market of the only league moves from `day`. */
function marketDay(game: MarketGame, day: number) {
	const [window] = windowsOf(game);
	if (!window) throw new Error("no window");
	const { openDay, closeDay } = window;
	let next = day;
	while ((next - openDay) % 7 !== 0 && next !== closeDay) next++;
	return next;
}

let game: MarketGame;
beforeEach(() => {
	game = marketCareer();
});

describe("an offer of the user's", () => {
	it("is their turn while someone asks for more", () => {
		const [answer] = answersIn(game.send("market.offer", low));
		expect(negotiationsOf(game)).toEqual([
			{
				offerId: `market-2026-0-forge-${SUB}`,
				from: "forge",
				to: "shoal",
				kind: "transfer",
				round: 1,
				...low,
				asks: { by: "club", amount: answer?.ask },
				status: "your-turn",
				day: null,
			},
		]);
	});

	it("is closed once refused, although it has rounds left", () => {
		const free = marketCareer({ free: true });
		insist(free, low);
		const { offerId } = negotiationsOf(free)[0] ?? {};
		free.send("market.withdraw", { offerId });
		expect(negotiationsOf(free)).toMatchObject([
			{ status: "closed", asks: null, day: null },
		]);
	});

	it("waits for a free agent until the day they choose", () => {
		const free = marketCareer({ free: true });
		insist(free, low);
		const [waiting] = negotiationsOf(free);
		expect(waiting).toMatchObject({
			status: "waiting",
			to: null,
			day: marketDay(free, marketOf(free).day),
		});
		while (negotiationsOf(free)[0]?.status === "waiting") {
			expect(marketOf(free).day).toBeLessThanOrEqual(waiting?.day ?? 0);
			playDay(free);
		}
		expect(marketOf(free).day).toBeGreaterThan(waiting?.day ?? 0);
		expect(negotiationsOf(free)).toMatchObject([{ status: "agreed" }]);
	});

	it("is agreed when it signs or renews them", () => {
		insist(game, low);
		expect(negotiationsOf(game)).toMatchObject([
			{ player: SUB, status: "agreed" },
		]);
		game = marketCareer();
		const { salary = 0 } = contractIn(game, "forge-mid") ?? {};
		insist(game, { player: "forge-mid", fee: 0, salary, years: 3 });
		expect(negotiationsOf(game)).toMatchObject([
			{ player: "forge-mid", status: "agreed" },
		]);
	});

	it("cannot go on once the window closes, unless it is a renewal", () => {
		game.send("market.offer", low);
		const renewal = { player: "forge-mid", fee: 0, salary: 20_000, years: 3 };
		game.send("market.offer", renewal);
		closeWindows(game);
		expect(negotiationsOf(game)).toMatchObject([
			{ player: SUB, status: "closed" },
			{ player: "forge-mid", status: "your-turn" },
		]);
	});
});

describe("an offer for one of the user's", () => {
	const rival = {
		...low,
		player: "forge-sub",
		from: "shoal",
		fee: 1_000,
	} as Parameters<typeof offerBy>[1];
	beforeEach(() => {
		offerBy(game, rival);
	});

	it("is their turn until the window closes", () => {
		expect(negotiationsOf(game)).toMatchObject([
			{
				from: "shoal",
				to: "forge",
				player: "forge-sub",
				status: "your-turn",
				day: closing(game),
			},
		]);
	});

	it("is closed once they refuse it", () => {
		const { offerId } = negotiationsOf(game)[0] ?? {};
		game.send("market.answer", { offerId, answer: "reject" });
		expect(negotiationsOf(game)).toMatchObject([{ status: "closed" }]);
	});

	it("waits for the player if it pays the clause (N2)", () => {
		game = marketCareer();
		sign(game, "forge-sub", { buyout: 1_000 });
		offerBy(game, rival);
		expect(negotiationsOf(game)).toMatchObject([
			{
				kind: "buyout",
				status: "waiting",
				day: marketDay(game, marketOf(game).day),
			},
		]);
	});
});

it("leaves out what other clubs negotiate, and everything without a club", () => {
	offerBy(game, { ...low, from: "breakwater" } as Parameters<
		typeof offerBy
	>[1]);
	expect(careerOf(game).market.negotiations).toHaveLength(1);
	expect(negotiationsOf(game)).toEqual([]);
	change(game, { sacked: { season: 2026, reason: "trust" as never } });
	expect(game.query("market.negotiations", {})).toBeNull();
	expect(careerCore().query("market.negotiations", {})).toBeNull();
});

it("shows the staff with the post offered, and not whose slot it is", () => {
	const staffed = staffMarket();
	const post = { role: "analyst", slot: 0 } as const;
	agree(staffed, { staff: "kit", post });
	expect(negotiationsOf(staffed)).toMatchObject([
		{ staff: "kit", post, kind: "sign", status: "waiting" },
	]);
	closeWindows(staffed);
	agree(staffed, { staff: "lou", post: { role: "headCoach" } });
	expect(negotiationsOf(staffed)[1]).toMatchObject({
		staff: "lou",
		status: "agreed",
		day: null,
	});
});
