import {
	marketClosed as closedView,
	type DirectorLimits,
	marketDirector,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { ceilDiv } from "../math/int";
import {
	appoint,
	delegate,
	directorGame,
	instruct,
	offersIn,
	playMarketDay,
	refused,
	setDirectorLevel,
} from "./director.fixtures";
import {
	careerOf,
	contractIn,
	limitsOf,
	negotiationOf,
	sign,
	spend,
} from "./market.fixtures";
import { marketClosed } from "./market-closed";
import { negotiationsOf } from "./market-views.fixtures";
import { need } from "./search/search.fixtures";
import {
	agree,
	closeWindows,
	known,
	postsIn,
	reopened,
	type StaffGame,
	staffIn,
	staffMarket,
} from "./staff-market.fixtures";

// The sporting director negotiates for the user (plan 30, D1 to D4; #1621).
// The properties of D1 and D2 are in `director-invariants.test.ts`.

const player = "breakwater-sub";
/** Someone of the staff without a club. */
const free = { staff: "kit", post: { role: "psychologist" } } as const;
const closed = (game: StaffGame) =>
	closedView.parse(marketClosed(game.session().state, game.told as never));
const directorIn = (game: StaffGame) =>
	marketDirector.nullable().parse(game.query("market.director", {}));

describe("the instructions (P5)", () => {
	it("hold for every operation, are saved and can be taken back", () => {
		const game = directorGame();
		expect(directorIn(game)).toEqual({
			director: {
				...{ person: "bo", level: 68 },
				...{ concession: 32, freeConcession: 100 },
			},
			away: false,
			limits: {},
		});
		expect(careerOf(game)).not.toHaveProperty("directorLimits");
		const limits = { maxSalary: 400_000, years: 3, maxFee: 900_000 };
		const facts = instruct(game, limits);
		known(facts);
		expect(facts).toMatchObject([{ type: "market.instructed", limits }]);
		expect(directorIn(game)?.limits).toEqual(limits);
		expect(reopened(game).career?.directorLimits).toEqual(limits);
		expect(game.attempt("market.instruct", limits)).toMatchObject({
			error: { code: "no-change" },
		});
		instruct(game, {});
		expect(directorIn(game)?.limits).toEqual({});
	});

	it("can be given before there is a director, but not without a club", () => {
		const game = staffMarket();
		instruct(game, { years: 1 });
		expect(directorIn(game)).toEqual({
			director: null,
			away: false,
			limits: { years: 1 },
		});
	});

	it.each<[string, object]>([
		["years", { years: 4 }],
		["years", { years: 0 }],
		["maxFee", { maxFee: -1 }],
		["maxSalary", { maxSalary: 0.5 }],
	])("are legal figures: %s", (path, limits) => {
		const game = directorGame();
		expect(() => game.attempt("market.instruct", limits)).toThrow(path);
	});
});

describe("D3 who negotiates", () => {
	it("is the user with the post empty or its holder away on a search", () => {
		const game = staffMarket();
		expect(directorIn(game)?.director).toBeNull();
		expect(delegate(game, { player })).toEqual(refused("noDirector"));
		appoint(game);
		game.send("search.start", { person: "bo", need });
		expect(directorIn(game)?.director).toBeNull();
		expect(delegate(game, { player })).toEqual(refused("noDirector"));
		game.send("search.cancel", { person: "bo" });
		expect(directorIn(game)?.director).toMatchObject({ person: "bo" });
	});

	it("leaves on a search without touching what they already agreed", () => {
		const game = directorGame();
		const thinking = { staff: "kit", post: { role: "analyst", slot: 1 } };
		expect(delegate(game, thinking).ok).toBe(true);
		const before = careerOf(game).market.negotiations;
		game.send("search.start", { person: "bo", need });
		expect(careerOf(game).market.negotiations).toEqual(before);
		playMarketDay(game);
		expect(careerOf(game).market.negotiations).toMatchObject([
			{ signed: true, director: { person: "bo" } },
		]);
	});

	it("is still the user in the talks they started before hiring one", () => {
		const game = staffMarket();
		const terms = { player, salary: 20_000, years: 2, fee: 0 };
		game.send("market.offer", terms);
		appoint(game);
		expect(delegate(game, { player })).toEqual(refused("alreadyStarted"));
		game.send("market.offer", terms);
		expect(negotiationOf(game, player)).toMatchObject({ round: 2 });
		expect(negotiationOf(game, player)).not.toHaveProperty("director");
	});

	it("is the user again once they take over the talks of the director", () => {
		const game = directorGame({ maxFee: 0 });
		expect(delegate(game, { player }).ok).toBe(true);
		const terms = { player, salary: 20_000, years: 2, fee: 1 };
		game.send("market.offer", terms);
		expect(negotiationOf(game, player)).not.toHaveProperty("director");
		expect(delegate(game, { player })).toEqual(refused("alreadyStarted"));
	});
});

describe("D1 within the instructions", () => {
	it("stops where the club asks for more, says why and goes on from there", () => {
		const game = directorGame({ maxFee: 0 });
		const contracts = careerOf(game).contracts;
		expect(delegate(game, { player }).ok).toBe(true);
		const asked = negotiationOf(game, player)?.asks;
		expect(asked).toMatchObject({ by: "club" });
		expect(careerOf(game).contracts).toEqual(contracts);
		expect(negotiationsOf(game)).toMatchObject([
			{
				status: "your-turn",
				round: 1,
				asks: asked,
				director: { person: "bo", saved: null, stopped: "maxFee" },
			},
		]);
		// With the same instructions, no round is spent.
		expect(delegate(game, { player })).toEqual(refused("maxFee"));
		instruct(game, { maxFee: asked?.amount ?? 0 });
		expect(delegate(game, { player }).ok).toBe(true);
		expect(negotiationOf(game, player)).toMatchObject({
			signed: true,
			round: 3,
			fee: asked?.amount,
		});
	});

	it("stops where the player asks for more than the highest salary", () => {
		const game = directorGame({ maxSalary: 20_000 });
		expect(delegate(game, { player }).ok).toBe(true);
		expect(negotiationsOf(game)).toMatchObject([
			{ round: 2, director: { stopped: "maxSalary" } },
		]);
	});

	it("stops at the club's limits, which an empty instruction leaves", () => {
		const game = directorGame();
		spend(game, "forge", limitsOf(game, "forge").wages - 20_000);
		expect(delegate(game, { player }).ok).toBe(true);
		expect(negotiationsOf(game)).toMatchObject([
			{ round: 2, director: { stopped: "clubLimits" } },
		]);
		expect(delegate(game, { player })).toMatchObject({
			error: { code: "over-wage-cap" },
		});
	});

	it("does not start what the instructions rule out", () => {
		const game = directorGame({ maxSalary: 1 });
		const before = careerOf(game);
		expect(delegate(game, { player })).toEqual(refused("maxSalary"));
		// He has a longer contract than one more season.
		instruct(game, { years: 1 });
		expect(delegate(game, { player: "forge-mid" })).toEqual(refused("years"));
		// A clause is public, so nobody has to ask for it.
		instruct(game, { maxFee: 0 });
		const hire = { staff: "gus", post: { role: "assistantCoach" } };
		expect(delegate(game, hire)).toEqual(refused("maxFee"));
		expect(careerOf(game).market).toEqual(before.market);
		expect(offersIn(game.told)).toEqual([]);
	});

	it("does not start without room for the least they can earn", () => {
		const game = directorGame();
		spend(game, "forge", limitsOf(game, "forge").wages);
		expect(delegate(game, { player })).toMatchObject({
			error: { code: "over-wage-cap" },
		});
		expect(negotiationOf(game, player)).toBeUndefined();
	});

	it("hires, pays clauses and renews, but never their own contract", () => {
		const game = directorGame();
		expect(delegate(game, { staff: "bo" })).toEqual(refused("ownContract"));
		const hire = { staff: "gus", post: { role: "assistantCoach" } };
		expect(delegate(game, hire).ok).toBe(true);
		expect(postsIn(game, "forge").assistantCoach).toBe("gus");
		closeWindows(game);
		for (const target of [
			{ staff: "kit", post: { role: "psychologist" } },
			{ staff: "cy" },
			{ player: "forge-mid" },
		])
			expect(delegate(game, target).ok).toBe(true);
		expect(postsIn(game, "forge").psychologist).toBe("kit");
		known(game.told);
		expect(careerOf(game).market.negotiations).toHaveLength(4);
		for (const offer of careerOf(game).market.negotiations)
			expect(offer).toMatchObject({ signed: true, director: { person: "bo" } });
	});

	it("waits with a free agent, who chooses among the clubs", () => {
		const game = directorGame();
		const target = { staff: "kit", post: { role: "analyst", slot: 1 } };
		expect(delegate(game, target).ok).toBe(true);
		const waiting = { status: "interested", director: { person: "bo" } };
		expect(careerOf(game).market.negotiations).toMatchObject([waiting]);
		expect(delegate(game, target)).toEqual(refused("alreadyStarted"));
		expect(reopened(game).career?.market.negotiations).toMatchObject([waiting]);
	});
});

describe("D1 when the instructions change", () => {
	it("asks for the years of today before giving a figure", () => {
		const game = directorGame({ maxSalary: 20_000, years: 2 });
		delegate(game, { player });
		expect(negotiationsOf(game)).toMatchObject([{ round: 2 }]);
		instruct(game, { years: 3 });
		expect(delegate(game, { player }).ok).toBe(true);
		expect(negotiationOf(game, player)).toMatchObject({
			signed: true,
			round: 3,
			years: 3,
		});
	});

	it("says that the years are what stops them", () => {
		const game = directorGame({ maxSalary: 20_000 });
		sign(game, "forge-mid", { untilSeason: 2027 });
		expect(delegate(game, { player: "forge-mid" }).ok).toBe(true);
		instruct(game, { years: 1 });
		expect(negotiationsOf(game)).toMatchObject([
			{ status: "your-turn", director: { stopped: "years" } },
		]);
		expect(delegate(game, { player: "forge-mid" })).toEqual(refused("years"));
	});

	it.each<[string, DirectorLimits]>([
		["maxSalary", { maxSalary: 1 }],
		["years", { years: 1 }],
	])("takes back an offer outside the new %s, and says it", (limit, limits) => {
		const game = directorGame({ years: 3 });
		delegate(game, free);
		const [pending] = careerOf(game).market.negotiations;
		expect(pending?.status).toBe("interested");
		const facts = instruct(game, limits);
		known(facts);
		expect(facts).toMatchObject([
			{ type: "market.instructed" },
			{ type: "market.offerAnswered", answer: "withdrawn", limit },
		]);
		expect(closed(game)).toMatchObject([
			{ outcome: "withdrawn", director: { stopped: limit } },
		]);
		playMarketDay(game);
		expect(staffIn(game, "kit")).toBeNull();
		// The round is spent, but there is another once the instruction fits.
		instruct(game, { years: 3 });
		expect(delegate(game, free).ok).toBe(true);
		// With the window closed the free staff sign at once (plan 29, F1).
		expect(careerOf(game).market.negotiations).toMatchObject([
			{ signed: true, round: 3, salary: pending?.salary },
		]);
	});

	it("goes on after the user takes back an offer of theirs", () => {
		const game = directorGame();
		delegate(game, free);
		const [pending] = careerOf(game).market.negotiations;
		game.send("market.withdraw", { offerId: pending?.offerId });
		expect(closed(game)).toMatchObject([
			{ outcome: "withdrawn", director: { stopped: null } },
		]);
		expect(delegate(game, free).ok).toBe(true);
		expect(careerOf(game).market.negotiations).toMatchObject([
			{ status: "interested", round: 3, salary: pending?.salary },
		]);
	});

	it("leaves the offers that still fit, and those of the user", () => {
		const game = directorGame({ years: 3 });
		delegate(game, free);
		const [pending] = careerOf(game).market.negotiations;
		instruct(game, { years: 3, maxSalary: pending?.salary ?? 0 });
		expect(careerOf(game).market.negotiations).toEqual([pending]);
		const own = directorGame();
		agree(own, { ...free, years: 3 });
		const before = careerOf(own).market;
		expect(before.negotiations).toMatchObject([{ status: "interested" }]);
		instruct(own, { maxSalary: 1, years: 1 });
		expect(careerOf(own).market).toEqual(before);
	});

	it("stands by what they had sent when they leave the post", () => {
		const game = directorGame({ maxSalary: 300_000 });
		delegate(game, free);
		game.send("staff.release", { staff: "bo" });
		expect(directorIn(game)?.director).toBeNull();
		playMarketDay(game);
		expect(staffIn(game, "kit")).toBe("forge");
	});
});

describe("the instructions of one operation", () => {
	/** Talks that stop at once for want of salary, with their own limits. */
	const stopped = (own: DirectorLimits, general: DirectorLimits = {}) => {
		const game = directorGame(general);
		expect(delegate(game, { player, instructions: own }).ok).toBe(true);
		return game;
	};
	const row = (game: StaffGame) => negotiationsOf(game)[0];

	it("count for it alone, and the general ones stay as they were", () => {
		const general = { maxSalary: 900_000 };
		const own = { maxSalary: 20_000, years: 3 };
		const game = stopped(own, general);
		expect(row(game)).toMatchObject({
			years: 3,
			director: { limits: own, own: true, stopped: "maxSalary" },
		});
		expect(directorIn(game)?.limits).toEqual(general);
		expect(careerOf(game).directorLimits).toEqual(general);
		known(game.told);
		expect(reopened(game).career?.market.negotiations).toEqual(
			careerOf(game).market.negotiations,
		);
		// The next operation starts from the general ones.
		expect(delegate(game, { player: "forge-mid" }).ok).toBe(true);
		const other = negotiationOf(game, "forge-mid")?.director;
		expect(other).toMatchObject({ limits: general });
		expect(other).not.toHaveProperty("own");
	});

	it("lift a general limit without changing it", () => {
		const game = directorGame({ maxFee: 0, maxSalary: 0 });
		expect(delegate(game, { player })).toEqual(refused("maxSalary"));
		expect(delegate(game, { player, instructions: {} }).ok).toBe(true);
		expect(negotiationOf(game, player)).toMatchObject({ signed: true });
	});

	it("do not follow the general ones, which reach every other talk", () => {
		const game = stopped({ maxSalary: 20_000 });
		instruct(game, { years: 1 });
		expect(row(game)?.director?.stopped).toBe("maxSalary");
		expect(delegate(game, { player })).toEqual(refused("maxSalary"));
		const plain = directorGame({ maxSalary: 20_000 });
		delegate(plain, { player });
		instruct(plain, {});
		expect(row(plain)?.director?.stopped).toBeNull();
		expect(delegate(plain, { player }).ok).toBe(true);
		expect(negotiationOf(plain, player)).toMatchObject({ signed: true });
	});

	it("are replaced on going on, and kept without new ones", () => {
		const game = stopped({ maxFee: 0 });
		const asked = negotiationOf(game, player)?.asks?.amount ?? 0;
		const next = { maxFee: asked, maxSalary: 20_000 };
		expect(delegate(game, { player, instructions: next }).ok).toBe(true);
		expect(row(game)?.director).toMatchObject({ limits: next, own: true });
		expect(delegate(game, { player })).toEqual(refused("maxSalary"));
	});

	it("keep an offer that waits, whatever the general ones say", () => {
		const game = directorGame();
		delegate(game, { ...free, instructions: { years: 3 } });
		const before = careerOf(game).market.negotiations;
		expect(before).toMatchObject([{ status: "interested" }]);
		instruct(game, { maxSalary: 1, years: 1 });
		expect(careerOf(game).market.negotiations).toEqual(before);
	});

	it("go once the talks close", () => {
		const game = directorGame({ years: 2 });
		delegate(game, { ...free, instructions: { years: 3 } });
		const [pending] = careerOf(game).market.negotiations;
		expect(row(game)?.director).toMatchObject({ own: true });
		game.send("market.withdraw", { offerId: pending?.offerId });
		// Its last round was made with them; the next one is not.
		expect(row(game)?.director?.limits).toEqual({ years: 3 });
		expect(row(game)?.director).not.toHaveProperty("own");
		expect(delegate(game, free).ok).toBe(true);
		const [offer] = careerOf(game).market.negotiations;
		expect(offer).toMatchObject({
			years: 2,
			director: { limits: { years: 2 } },
		});
		expect(offer?.director).not.toHaveProperty("own");
	});
});

describe("D2 the level of the director", () => {
	it.each([
		[100, 0],
		[0, 100],
	])("at level %i gives %i thousandths over what is asked", (level, over) => {
		const game = directorGame();
		setDirectorLevel(game, level);
		expect(directorIn(game)?.director?.concession).toBe(over);
		expect(delegate(game, { player }).ok).toBe(true);
		const [first, second, third] = offersIn(game.told);
		const { price, wage } = asksOf(game);
		const raised = (ask: number) => ceilDiv(ask * (1000 + over), 1000);
		expect(first).toMatchObject({ fee: 0, salary: 20_000, years: 2 });
		expect(second).toMatchObject({ fee: raised(price), salary: 20_000 });
		expect(third).toMatchObject({ fee: raised(price), salary: raised(wage) });
		expect(contractIn(game, player)?.salary).toBe(raised(wage));
	});

	it.each([0, 68, 100])(
		"at level %i gives a free agent the same tenth over what they ask",
		(level) => {
			const game = directorGame();
			setDirectorLevel(game, level);
			expect(delegate(game, free).ok).toBe(true);
			const { price: ask } = asksOf(game);
			expect(offersIn(game.told)).toMatchObject([
				{ salary: 0 },
				{ salary: ceilDiv(ask * 11, 10) },
			]);
			// Nor past an instruction, or a limit of the club.
			const tight = directorGame({ maxSalary: ask + 1 });
			setDirectorLevel(tight, level);
			expect(delegate(tight, free).ok).toBe(true);
			expect(offersIn(tight.told).at(-1)).toMatchObject({ salary: ask + 1 });
		},
	);

	it("never offers over an instruction to give in", () => {
		const open = directorGame();
		setDirectorLevel(open, 0);
		delegate(open, { player });
		const { price, wage } = asksOf(open);
		const game = directorGame({ maxFee: price + 1, maxSalary: wage + 1 });
		setDirectorLevel(game, 0);
		delegate(game, { player });
		expect(negotiationOf(game, player)).toMatchObject({
			signed: true,
			fee: price + 1,
			salary: wage + 1,
		});
	});
});

/** What his club and he asked for, in order. */
function asksOf(game: StaffGame) {
	const [price = 0, wage = 0] = game.told.flatMap(({ type, ask }) =>
		type === "market.offerAnswered" && typeof ask === "number" ? [ask] : [],
	);
	return { price, wage };
}

describe("D4 the breakdown of a deal", () => {
	const deal = (limits: DirectorLimits) => {
		const game = directorGame(limits);
		expect(delegate(game, { player }).ok).toBe(true);
		return { game, offer: negotiationOf(game, player) };
	};

	it("names the director and what is left of each instruction", () => {
		const limits = { years: 2, maxSalary: 900_000, maxFee: 3_000_000 };
		const { game, offer } = deal(limits);
		expect(offer).toMatchObject({ signed: true, years: 2 });
		const director = {
			person: "bo",
			level: 68,
			limits,
			saved: {
				salary: limits.maxSalary - (offer?.salary ?? 0),
				fee: limits.maxFee - (offer?.fee ?? 0),
			},
		};
		expect(negotiationsOf(game)).toMatchObject([{ director }]);
		expect(closed(game)).toMatchObject([{ outcome: "signed", director }]);
		// It is what they were then, whatever happens to them later.
		game.send("staff.release", { staff: "bo" });
		expect(closed(game)).toMatchObject([{ director }]);
		expect(reopened(game).career?.market.negotiations).toContainEqual(offer);
	});

	it("has nothing to compare with without an instruction or a fee", () => {
		const { game } = deal({ maxSalary: 900_000 });
		expect(closed(game)[0]?.director?.saved).toMatchObject({ fee: null });
		const renewal = directorGame({ maxFee: 5, maxSalary: 2_000_000 });
		expect(delegate(renewal, { player: "forge-mid" }).ok).toBe(true);
		expect(closed(renewal)[0]?.director?.saved?.fee).toBeNull();
	});

	it("is not there in what the user negotiates", () => {
		const game = directorGame();
		game.send("market.offer", { player, salary: 20_000, years: 2, fee: 0 });
		expect(negotiationsOf(game)[0]).not.toHaveProperty("director");
	});
});
