import { careerFacts, marketSearches, staffId } from "@rift-legends/contracts";
import { expect, it } from "vitest";
import { createOddsReader } from "../../odds/reader";
import { pressContinue } from "../continue.fixtures";
import {
	careerOf,
	change,
	enrich,
	type MarketGame,
	playDay,
} from "../market.fixtures";
import { clubOverview, playerRow } from "../market-views.fixtures";
import { offerStaffFrom } from "../staff-market";
import {
	agree,
	asClub,
	reopened,
	signStaff,
	staffMarket,
} from "../staff-market.fixtures";
import { lastDay, need, rest } from "./search.fixtures";

const order = (game: MarketGame, person = "cy") =>
	game.send("search.start", { person, need });
const searches = (game: MarketGame) =>
	marketSearches.parse(game.query("market.searches", {}));

it("E1: the club's assistant and analysts can take one order each", () => {
	const game = staffMarket();
	const [started] = order(game);
	expect(careerFacts.schema.parse(started)).toMatchObject({
		type: "search.started",
		person: "cy",
		need,
		day: -1,
		until: 9,
	});
	for (const person of ["cy", "ana", "gus", "nobody"])
		expect(game.attempt("search.start", { person, need }).ok).toBe(false);
	order(game, "bo");
	expect(searches(game)).toMatchObject({
		available: [],
		running: [{ person: "cy" }, { person: "bo" }],
		lists: [],
	});
	const [closed] = game.send("search.cancel", { person: "bo" });
	expect(careerFacts.schema.parse(closed)).toMatchObject({
		type: "search.finished",
		person: "bo",
		found: { closed: "cancelled" },
	});
	expect(game.attempt("search.cancel", { person: "bo" }).ok).toBe(false);
	expect(searches(game)).toMatchObject({
		available: [{ person: "bo", days: 9 }],
		running: [{ person: "cy" }],
		lists: [],
	});
});

it("E1, P9: the director appraises unless out searching", () => {
	const game = staffMarket();
	const by = () => game.query("market.appraisal", { player: "shoal-mid" }).by;
	game.send("staff.assign", {
		team: "forge",
		post: { role: "sportingDirector" },
		person: "bo",
	});
	expect(by()).toBe("bo");
	order(game, "bo");
	expect(by()).toBe("cy");
	expect(reopened(game).career?.searches).toEqual(careerOf(game).searches);
	game.send("search.cancel", { person: "bo" });
	expect(by()).toBe("bo");
});

it("E2: the next analyst appraises, or nobody, until they return", () => {
	const game = staffMarket();
	const by = () => game.query("market.appraisal", { player: "shoal-mid" }).by;
	game.send("staff.assign", {
		team: "forge",
		post: { role: "analyst", slot: 1 },
		person: "bo",
	});
	expect(by()).toBe("bo");
	order(game, "bo");
	expect(by()).toBe("cy");
	order(game);
	expect(by()).toBeNull();
	game.send("search.cancel", { person: "bo" });
	expect(by()).toBe("bo");
});

it("E2: the market counts only staff on duty and uses the vacant range", () => {
	const game = staffMarket();
	const vacant = staffMarket();
	vacant.send("staff.assign", {
		team: "forge",
		post: { role: "analyst", slot: 0 },
		person: null,
	});
	const value = (own: MarketGame) => playerRow(own, "shoal-mid")?.value;
	const before = value(game);
	order(game);
	expect(value(game)).toEqual(value(vacant));
	expect(value(game)).not.toEqual(before);
	expect(clubOverview(game).posts).toEqual(clubOverview(vacant).posts);
	order(game, "bo");
	expect(clubOverview(game).posts.filled).toBe(1);
});

it("E4: a new post ends the order even when the new post can search", () => {
	const game = staffMarket();
	order(game);
	order(game, "bo");
	const facts = game.send("staff.assign", {
		team: "forge",
		post: { role: "assistantCoach" },
		person: "cy",
		swap: true,
	});
	expect(facts.slice(1)).toMatchObject([
		{ type: "search.finished", person: "cy", found: { closed: "changedPost" } },
		{ type: "search.finished", person: "bo", found: { closed: "changedPost" } },
	]);
	expect(searches(game)).toMatchObject({ running: [], lists: [] });
});

it.each(["release", "buyout", "club"])(
	"E4: %s ends the order without a list",
	(why) => {
		const game = staffMarket();
		enrich(game, "forge", "shoal");
		signStaff(game, "cy", { buyout: 50_000 });
		order(game);
		const offerId = "offer-2026-0-shoal";
		change(game, {
			offers: [{ team: "shoal", kind: "preseason", offerId, expires: 40 }],
		});
		const facts =
			why === "club"
				? game.send("career.acceptOffer", { offerId })
				: why === "release"
					? game.send("staff.release", { staff: "cy" })
					: asClub(game, offerStaffFrom, {
							staff: "cy",
							from: "shoal",
							post: { role: "assistantCoach" },
							salary: 1_000_000,
							years: 3,
						});
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "search.finished",
				person: "cy",
				found: { closed: why === "club" ? "changedClub" : "leftClub" },
			}),
		);
		expect(searches(game)).toMatchObject({ running: [], lists: [] });
	},
);

it("E6: a save with no orders stays untouched and one in progress reopens", () => {
	const game = staffMarket();
	expect(reopened(game).career).not.toHaveProperty("searches");
	order(game);
	expect(reopened(game).career?.searches).toEqual(careerOf(game).searches);
});

it("E6: a save cannot duplicate an order or invent its scout or deadline", () => {
	const game = staffMarket();
	order(game);
	const { running, lists } = searches(game);
	const [search] = running;
	if (!search) throw new Error("no order");
	for (const invalid of [
		[search, search],
		[{ ...search, until: search.day + 15 }],
		[{ ...search, person: staffId.parse("unknown") }],
	]) {
		change(game, { searches: { running: invalid, lists } });
		expect(() => reopened(game)).toThrow("not a career this build writes");
	}
});

it("E2: the preview has no analyst while the only one is away", () => {
	const game = staffMarket();
	order(game);
	while (!game.season()?.season?.pending) pressContinue(game);
	const series = game.season()?.season?.pending;
	if (!series) throw new Error("no series");
	const preview = createOddsReader()(game.session().state, {
		screen: "preview",
		series,
	});
	expect(preview?.view).toEqual({ chance: null, name: null });
});

it("E4: a signing for their post ends the order", () => {
	const game = staffMarket();
	order(game);
	agree(game, { staff: "kit", post: { role: "analyst", slot: 0 } });
	expect(searches(game).running).toHaveLength(1);
	const facts = playDay(game);
	expect(facts).toContainEqual(
		expect.objectContaining({
			type: "search.finished",
			person: "cy",
			found: { closed: "changedPost" },
		}),
	);
	expect(searches(game)).toMatchObject({ running: [], lists: [] });
});

it("E3: an order is only taken if they are back by the last series", () => {
	const game = staffMarket();
	const last = lastDay(game);
	rest(game, last - 10);
	expect(searches(game).available).toMatchObject([
		{ person: "cy", days: 10, until: last, inTime: true },
		{ person: "bo", days: 9, until: last - 1, inTime: true },
	]);
	rest(game, last - 9);
	expect(searches(game).available).toMatchObject([
		{ person: "cy", until: last + 1, inTime: false },
		{ person: "bo", until: last, inTime: true },
	]);
	expect(game.attempt("search.start", { person: "cy", need })).toMatchObject({
		ok: false,
		error: { code: "wrong-action" },
	});
	order(game, "bo");
});
