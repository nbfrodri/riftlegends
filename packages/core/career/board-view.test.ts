import {
	type CareerManager,
	type CareerOffers,
	careerViews,
	checkSavedCareer,
} from "@rift-legends/contracts";
import { beforeAll, describe, expect, it } from "vitest";
import type { AiBoard } from "./ai-boards";
import { badYear, boardCareer, inTwoSplits } from "./ai-boards.fixtures";
import { newlyInDanger } from "./board-view";
import type { Career } from "./career";
import { careerCore, forgeAt } from "./career.fixtures";
import { boardObjectives } from "./objectives";
import { prestigeContent } from "./prestige";
import { TRUST_MAX } from "./sacking";
import { parseCareer, readCareer } from "./saved-career";

// Plan 52, part A (#2045): how much each board trusts its manager, in the
// card of the club and in its offers.

const year = 2026;
const verdicts = (...met: boolean[]) =>
	met.map((ok, n) => ({ id: `o${n}`, met: ok }));

/** Shoal's board after a closed season with these verdicts. */
const after = (...met: boolean[]): AiBoard => ({
	previous: { season: year - 1, objectives: verdicts(...met) },
	current: { season: year, objectives: [] },
	trust: TRUST_MAX,
	reason: null,
});

/** A new career whose Shoal has `board` and a manager since `since`. */
function withBoard(
	board: AiBoard,
	{ since = year - 2, ...change }: Partial<Career> & { since?: number } = {},
) {
	const game = careerCore({ fictional: forgeAt() });
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const session = game.session();
	const { career } = session.state;
	if (!career) throw new Error("no career");
	const next = {
		...career,
		managers: career.managers.map((manager) =>
			manager.team === "shoal" ? { ...manager, since } : manager,
		),
		aiBoards: new Map(career.aiBoards).set("shoal", board),
		...change,
	};
	game.restore({ ...session, state: { ...session.state, career: next } });
	return { game, career: next };
}

/** Shoal's board in a season of two objectives, with these verdicts so far. */
function inTwo(previous: AiBoard["previous"], ...met: boolean[]) {
	const { season, finances } = withBoard(after()).career;
	if (!season.season) throw new Error("no season");
	const two = inTwoSplits(season.season);
	const asked = boardObjectives(prestigeContent(two, finances), "shoal");
	expect(asked.objectives).toHaveLength(2);
	const objectives = verdicts(...met).map((verdict, n) => ({
		...verdict,
		id: asked.objectives[n]?.id ?? verdict.id,
	}));
	const current = { season: year, objectives };
	return withBoard(
		{ ...after(), previous, current },
		{ season: { ...season, season: two } },
	).game;
}

type Game = ReturnType<typeof careerCore>;
const boardOf = (game: Game, team = "shoal") => {
	const view = game.query("career.manager", { team });
	expect(careerViews.manager.parse(view)).toEqual(view);
	return (view as unknown as CareerManager).board;
};

describe("the board of an AI club in its card", () => {
	it("gives the trust and the seasons that count, as the user's (M1)", () => {
		const { game } = withBoard(after(true, false, false));
		expect(boardOf(game)).toEqual({
			trust: 3668,
			steps: [
				{
					season: year - 1,
					// What each took when it came: the second miss made the year bad.
					objectives: [
						{ id: "o0", met: true, moved: 0 },
						{ id: "o1", met: false, moved: -222 },
						{ id: "o2", met: false, moved: -6110 },
					],
					delta: -6332,
					trust: 3668,
				},
			],
			protected: false,
			inDanger: true,
			// A bad year before: the first miss of this one repeats it.
			nextMissSacks: true,
		});
		expect(boardOf(withBoard(after(true, true, false)).game)).toMatchObject({
			inDanger: false,
		});
	});

	it("gives the user's own in their club (M1)", () => {
		const { game } = withBoard(after(), {
			history: [{ season: year - 1, objectives: verdicts(true, false, false) }],
		});
		expect(boardOf(game, "forge")).toEqual(
			game.query("career.overview", {}).board,
		);
		expect(boardOf(game, "forge")).toMatchObject({ inDanger: true });
	});

	it("forgets the year before last as the season starts, not with its first verdict", () => {
		const { career } = withBoard(after());
		const [asked] = career.objectives;
		if (!asked) throw new Error("no objective");
		const trustAt = (placement?: number) => {
			const { game } = withBoard(after(), {
				history: [
					{ season: year - 2, objectives: verdicts(true, false, false) },
					{ season: year - 1, objectives: verdicts(true, true, false) },
				],
				objectives: [asked, { ...asked, id: "forge-league/summer" }],
				verdicts: placement
					? [{ objective: asked.id, met: false, placement }]
					: [],
			});
			return boardOf(game, "forge");
		};
		expect(trustAt()?.steps.map(({ season }) => season)).toEqual([year - 1]);
		// So a miss can never raise what the meter shows.
		expect(trustAt(9)?.trust).toBeLessThan(trustAt()?.trust ?? 0);
	});

	it("counts only the objectives still to come (M2)", () => {
		const { previous } = after(true, false, false);
		expect(boardOf(inTwo(previous, true))).toMatchObject({ inDanger: false });
		// Nothing is left to miss: half met is no bad season.
		expect(boardOf(inTwo(previous, false, true))).toMatchObject({
			inDanger: false,
		});
	});

	it("says when the next miss alone sacks (M2)", () => {
		const { previous } = after(true, true, true);
		// The one still to come can be met: a first miss is not a whole season.
		const oneOfTwo = { trust: 9167, inDanger: true, nextMissSacks: true };
		expect(boardOf(inTwo(previous, false))).toMatchObject(oneOfTwo);
		const { career } = withBoard(after());
		const [asked] = career.objectives;
		if (!asked) throw new Error("no objective");
		const { game } = withBoard(after(), {
			history: [{ season: year - 1, objectives: verdicts(true) }],
			objectives: [asked, { ...asked, id: "forge-league/summer" }],
			verdicts: [{ objective: asked.id, met: false, placement: 9 }],
		});
		expect(boardOf(game, "forge")).toMatchObject(oneOfTwo);
	});

	it("says a newcomer cannot be sacked, never in danger (M3)", () => {
		const { game } = withBoard(
			{ ...after(), current: { season: year, objectives: verdicts(false) } },
			{ since: year },
		);
		expect(boardOf(game)).toMatchObject({
			protected: true,
			inDanger: false,
			nextMissSacks: false,
		});
	});

	it("leaves out what the club missed before its manager came (M3)", () => {
		const { game } = withBoard(
			{
				previous: undefined,
				current: { season: year, objectives: verdicts(false, false) },
				trust: TRUST_MAX,
				reason: null,
				inherited: ["o0", "o1"],
			},
			{ since: year },
		);
		expect(boardOf(game)).toMatchObject({ trust: TRUST_MAX, steps: [] });
	});

	it("is absent with the sacking off (M3)", () => {
		const { game } = withBoard(after(false), { sacking: false });
		expect(boardOf(game)).toBeUndefined();
		expect(boardOf(game, "forge")).toBeUndefined();
	});
});

describe("the fact of a manager who comes to be in danger", () => {
	const careerOf = (game: Game) => {
		const { career } = game.session().state;
		if (!career) throw new Error("no career");
		return career;
	};
	const good = after(true, true, true).previous;
	const bad = after(true, false, false).previous;
	const told = (from: Game, to: Game) =>
		newlyInDanger(careerOf(from), careerOf(to)).filter(
			({ team }) => team === "shoal",
		);

	it("keeps whether the next miss alone sacks, as the club's card", () => {
		const missed = inTwo(good, false);
		expect(told(inTwo(good), missed)).toMatchObject([
			{ trust: boardOf(missed)?.trust, nextMissSacks: true },
		]);
		// Nothing is left this season: the next bad one sacks.
		const closed = inTwo(good, true, false, false);
		expect(told(inTwo(good), closed)).toMatchObject([{ nextMissSacks: false }]);
	});

	it("comes again in a season only after leaving the danger", () => {
		const safe = inTwo(bad, true);
		expect(boardOf(safe)).toMatchObject({ inDanger: false });
		expect(told(inTwo(bad), inTwo(bad))).toEqual([]);
		expect(told(inTwo(bad), safe)).toEqual([]);
		expect(told(safe, inTwo(bad))).toHaveLength(1);
	});
});

describe("the board behind an offer (M5)", () => {
	const offers = [
		{ offerId: "o1", team: "shoal", expires: 9, kind: "preseason" as const },
	];
	const offerOf = (game: Game) => {
		const view = game.query("career.offers", {}) as unknown as CareerOffers;
		expect(careerViews.offers.parse(view)).toEqual(view);
		return view[0];
	};

	it("says how much it trusts its manager, as the club's card", () => {
		const { game } = withBoard(after(true, false, false), { offers });
		expect(offerOf(game)?.board).toEqual(boardOf(game));
		expect(offerOf(game)?.managerSacked).toBeUndefined();
	});

	it("says when it has just sacked them", () => {
		const { career } = withBoard(after());
		const { game } = withBoard(
			{ ...after(), dismissed: "manager-1" },
			{
				offers,
				managers: career.managers.map((manager) =>
					manager.team === "shoal" ? { ...manager, team: null } : manager,
				),
			},
		);
		expect(offerOf(game)).toMatchObject({ managerSacked: true });
		expect(offerOf(game)?.board).toBeUndefined();
	});
});

describe("after a bad year", () => {
	let bad: ReturnType<typeof boardCareer>;
	beforeAll(() => {
		bad = boardCareer(badYear);
	});

	it("only reads: the career and what it says are the same reopened (M4)", () => {
		const { game, facts, saved } = bad;
		const session = game.session();
		const live = boardOf(game, "forge");
		expect(live).toMatchObject({ inDanger: true, protected: false });
		expect(game.session()).toBe(session);
		const checked = checkSavedCareer(parseCareer(saved));
		if (!checked) throw new Error("invalid career");
		const { setup } = session.state;
		game.restore({ ...session, state: readCareer(setup, checked, facts) });
		expect(boardOf(game, "forge")).toEqual(live);
	});
});
