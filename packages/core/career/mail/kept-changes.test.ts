import { isNewMail, type KeptMessage } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import type { Career } from "../career";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	enrich,
	negotiationOf,
	offerBy,
	onDay,
} from "../market.fixtures";
import { offerStaffFrom } from "../staff-market";
import {
	asClub,
	closeWindows,
	type StaffGame,
	staffContractIn,
	staffMarket,
} from "../staff-market.fixtures";
import {
	asked,
	feeBelowClause,
	id,
	kept,
	nextSeason,
	received,
	resolved,
	type Told,
	tell,
	wanted,
} from "./kept.fixtures";
import { benchOffer, keptOf, mailFileOf, mailOf } from "./mail.fixtures";

// Plan 56, G1 to G5 (#2122): a closed message never changes, and the user
// takes up what the club they join has open.

/** Takes the bench of `team`, as the user does. */
function join(game: StaffGame, team: string) {
	const bench = benchOffer(team, 40);
	const offerId = `${bench.offerId}-${game.session().position}`;
	tell(game, { type: "career.offerReceived", ...bench, offerId });
	change(game, { offers: [{ ...bench, offerId }] as Career["offers"] });
	return game.send("career.acceptOffer", { offerId });
}

/** The user asks Breakwater for its substitute and hears a price. */
function countered(game: StaffGame, from = "forge") {
	enrich(game, from);
	const terms = { player: id("breakwater-sub"), fee: 1, salary: 900_000 };
	const offer = { ...terms, years: 2 };
	const facts =
		from === careerOf(game).team
			? game.send("market.offer", offer)
			: offerBy(game, { from, ...offer });
	expect(answersIn(facts).at(-1)).toMatchObject({ answer: "counter" });
	return negotiationOf(game, "breakwater-sub", from)?.offerId ?? "";
}

const of = (messages: readonly KeptMessage[], kind: KeptMessage["kind"]) =>
	messages.filter((message) => message.kind === kind);
const talks = (game: StaffGame) => of(kept(game).messages, "talks");

const everyWaitingIsFollowed = (game: StaffGame) =>
	expect(Object.keys(kept(game).waiting).sort()).toEqual(
		mailOf(game)
			.map((message) => message.id)
			.sort(),
	);

describe("joining a club with something open (G1, G4)", () => {
	it("takes up its counter, which no fact had told, and keeps its end", () => {
		const game = staffMarket();
		// As the career hushes the market of the AI clubs (#1619).
		const offerId = countered(game, "shoal");
		join(game, "shoal");
		expect(mailOf(game).map((message) => message.id)).toContain(
			`counter-${offerId}`,
		);
		everyWaitingIsFollowed(game);
		closeWindows(game);
		expect(talks(game)).toMatchObject([
			{ team: "shoal", club: "breakwater", outcome: "expired" },
		]);
	});

	it("takes up what was left open on going back within the window", () => {
		const game = staffMarket();
		const offerId = wanted(game);
		countered(game);
		join(game, "sunspoke");
		const closed = kept(game).messages;
		expect(closed).toHaveLength(3);
		join(game, "forge");
		expect(Object.keys(kept(game).waiting)).toHaveLength(2);
		everyWaitingIsFollowed(game);
		game.send("market.answer", { offerId, answer: "reject" });
		const { messages } = kept(game);
		expect(messages[0]).toMatchObject({
			kind: "offers",
			offers: [{ outcome: "refused" }],
		});
		expect(messages.slice(-3)).toEqual(closed);
	});

	it("tells nothing of a club with nothing open, nor of what closed", () => {
		const game = staffMarket();
		countered(game, "shoal");
		closeWindows(game);
		const facts = join(game, "shoal");
		expect(facts.filter(({ type }) => type.startsWith("market."))).toEqual([]);
		expect(talks(game)).toEqual([]);
	});
});

describe("a closed message never changes", () => {
	const lapsed = () => {
		const game = staffMarket();
		countered(game);
		closeWindows(game);
		tell(game, { type: "competition.seriesPending", day: 20 });
		const messages = talks(game);
		expect(messages).toMatchObject([{ outcome: "expired" }]);
		return { game, messages };
	};

	it("on changing club", () => {
		const { game, messages } = lapsed();
		join(game, "sunspoke");
		expect(talks(game)).toEqual(messages);
	});

	it("on a sacking, nor in the next season", () => {
		const { game, messages } = lapsed();
		tell(game, { type: "career.sacked", season: 2026, reason: "grave" });
		change(game, { sacked: { season: 2026, reason: "grave" } });
		expect(talks(game)).toEqual(messages);
		tell(game, nextSeason(game, 2027));
		expect(talks(game)).toEqual(messages);
	});
});

it("an unreadable end does not swallow what comes in later seasons (G3)", () => {
	const game = staffMarket();
	wanted(game);
	tell(game, asked("forge-top"), asked("forge-mid"));
	tell(game, resolved("forge-top", "perhaps"), resolved("forge-mid", "accept"));
	tell(game, nextSeason(game, 2027));
	const offer = {
		...{ type: "market.offerMade", offerId: "market-2027-0-shoal-forge-sub" },
		...{ from: "shoal", to: "forge", player: "forge-sub", kind: "transfer" },
		...{ round: 1, fee: 9, salary: 9, years: 1, buyout: 9, day: 1 },
	};
	const answer = { type: "market.offerAnswered", offerId: offer.offerId };
	// The same names again, before the season that closes the old ones.
	tell(game, asked("forge-top"), offer);
	tell(game, resolved("forge-top", "reject"));
	tell(game, { ...answer, by: "player", answer: "accept" });
	tell(game, { ...answer, by: "club", answer: "reject" });
	const { messages } = kept(game);
	expect(of(messages, "requests")).toMatchObject([
		{ year: 2027, players: [{ player: "forge-top", outcome: "refused" }] },
	]);
	expect(of(messages, "offers")).toMatchObject([
		{ year: 2027, offers: [{ club: "shoal", outcome: "refused" }] },
	]);
	// What could be read of the old one is told once its season is long over.
	tell(game, nextSeason(game, 2028));
	expect(of(kept(game).messages, "requests")).toMatchObject([
		{ year: 2027 },
		{ year: 2026, players: [{ player: "forge-mid", outcome: "met" }] },
	]);
	expect(mailFileOf(game.told).file.mailThreads()).toEqual([]);
});

it("is over again with another round after a message was closed (G1)", () => {
	const game = staffMarket();
	const offerId = wanted(game);
	tell(game, {
		...{ type: "market.offerAnswered", offerId, day: 1 },
		...{ by: "club", answer: "accept" },
	});
	tell(game, {
		...{ type: "market.offerAnswered", offerId, day: 1 },
		...{ by: "player", answer: "counter", ask: 9 },
	} as Told);
	const closed = mailFileOf(game.told).file;
	expect(closed.mailRows(undefined, 9)).toHaveLength(1);
	const second = {
		...game.told.find(({ type }) => type === "market.offerMade"),
		...{ type: "market.offerMade", round: 2 },
	};
	tell(game, second);
	expect(mailFileOf(game.told).file.mailRows(undefined, 9)).toEqual([]);
});

describe("whose facts they are", () => {
	const verdictOf = (...changes: object[]) => {
		const game = staffMarket();
		const { objectives } = careerOf(game);
		const placement = objectives.find(({ kind }) => kind === "placement");
		if (!placement) throw new Error("no placement objective");
		const objective = placement.id;
		tell(
			game,
			...changes.map((own) => ({
				...{ type: "career.objectiveChanged", team: "forge", season: 2026 },
				...{ objective, target: "notLast", dilemma: "dilemma-1" },
				...own,
			})),
			{
				type: "career.objectiveResolved",
				...{ objective, met: true, placement: 1 },
			},
		);
		const [verdict] = of(kept(game).messages, "objective");
		if (verdict?.kind !== "objective") throw new Error("no verdict");
		return { before: placement, told: verdict.objective };
	};

	it("tells an objective as it was changed, but not another club's", () => {
		const changed = verdictOf({});
		expect(changed.told).toEqual({ ...changed.before, target: "notLast" });
		expect(changed.before).not.toEqual(changed.told);
		for (const other of [{ team: "shoal" }, { season: 2025 }]) {
			const same = verdictOf(other);
			expect(same.told).toEqual(same.before);
		}
	});

	it("leaves out the staff other clubs lose, also without a club", () => {
		const game = staffMarket();
		enrich(game, "breakwater");
		const poach = (staff: string) => {
			const { salary = 0 } = staffContractIn(game, staff) ?? {};
			const post = { role: "assistantCoach" };
			const terms = { from: "breakwater", staff, post, years: 3 };
			const facts = asClub(game, offerStaffFrom, { ...terms, salary });
			const { ask } = answersIn(facts).at(-1) ?? {};
			if (ask) asClub(game, offerStaffFrom, { ...terms, salary: ask });
		};
		poach("gus");
		expect(game.told.map(({ type }) => type)).toContain("staff.signed");
		expect(kept(game).messages).toEqual([]);
		tell(game, { type: "career.sacked", season: 2026, reason: "grave" });
		change(game, { sacked: { season: 2026, reason: "grave" } });
		const before = game.told.filter(({ type }) => type === "staff.signed");
		poach("bo");
		expect(
			game.told.filter(({ type }) => type === "staff.signed"),
		).toHaveLength(before.length + 1);
		expect(kept(game).messages).toEqual([]);
	});
});

it("has what lapsed on one page only (G5)", () => {
	const game = staffMarket();
	const benches = (count: number) => {
		for (let i = 0; i < count; i++) {
			const offerId = `bench-${game.told.length}`;
			tell(
				game,
				{ ...received("shoal"), offerId },
				{ type: "career.offerDeclined", offerId },
			);
		}
	};
	benches(35);
	countered(game);
	closeWindows(game);
	benches(5);
	const first = kept(game);
	expect(of(first.messages, "talks")).toHaveLength(1);
	if (!first.next) throw new Error("one page");
	const second = keptOf(game, game.told, first.next);
	expect(of(second.messages, "talks")).toEqual([]);
});

it("marks as new what comes of a clause paid (G6)", () => {
	const game = staffMarket();
	wanted(game, { fee: feeBelowClause(game) + 1 });
	const seen = kept(game).end;
	onDay(game, 0);
	expect(contractIn(game, "forge-sub")).toBeDefined();
	// The career rests on the next day of the market, which answers as it ends.
	for (const _ of ["rests", "answers"])
		game.send("season.playDay", {
			day: Number(game.query("season.overview", {}).day),
		});
	const [message] = of(kept(game).messages, "offers");
	expect(message).toMatchObject({ offers: [{ clause: true }] });
	expect(message && isNewMail(message, seen)).toBe(true);
});
