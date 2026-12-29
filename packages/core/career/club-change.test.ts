import {
	careerCommands,
	careerFacts,
	checkSavedCareer,
	parseCommand,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { packagedDraftContent } from "../content";
import { CONTENT_VERSION } from "../version";
import type { Career } from "./career";
import { careerCore, type Fact, shortLeague } from "./career.fixtures";
import { careerDispatcher } from "./handlers";
import type { OpenOffer } from "./offers";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// Plan 14 §6.2, C1 to C5 (#1101): the user takes an offer and the career goes
// on with the new club, or turns it down. The offers are built into the state:
// the preseason's come with `career.nextSeason` (`career-next-season.test.ts`)
// and the vacancies' with #1604. The middle of a season is in
// `career-club-change.test.ts`.

const start = { team: "forge", content: "fictional", seed: 7 } as const;

const offer = (team: string, over: Partial<OpenOffer> = {}): OpenOffer => ({
	offerId: `offer-2026-0-${team}`,
	team,
	expires: 20,
	kind: "preseason",
	...over,
});

type Game = ReturnType<typeof careerCore>;

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

/** Replaces some of the career's state, as a core that read it back would. */
const withCareer = (game: Game, over: Partial<Career>) => {
	const session = game.session();
	game.restore({
		...session,
		state: {
			...session.state,
			career: { ...careerOf(game), ...over },
		},
	});
};

/** A career of a league of four, at the start of its first season. */
function newCareer(offers: readonly OpenOffer[] = [offer("shoal")]) {
	const game = careerCore({
		fictional: () => ({
			content: packagedDraftContent,
			match: shortLeague(4),
			version: CONTENT_VERSION,
		}),
	});
	game.send("career.create", start);
	withCareer(game, { offers });
	return game;
}

/** Sends the same command twice with the same expected position (C4). */
function sentTwice(
	game: Game,
	kind: "career.acceptOffer" | "career.declineOffer",
) {
	const first = game.session();
	const command = parseCommand(careerCommands, {
		v: 1,
		sessionId: 1,
		kind,
		expectedPosition: first.position,
		payload: { offerId: "offer-2026-0-shoal" },
	});
	if (!command.ok) throw new Error("not a command");
	const once = careerDispatcher.handle(first, command.command);
	return {
		once,
		again: careerDispatcher.handle(once.session, command.command),
	};
}

const expired = { ok: false, error: { code: "offer-expired" } };
const wrongAction = { ok: false, error: { code: "wrong-action" } };

describe("C1 accepting an offer", () => {
	it("changes the career's club and lapses the other offers, in one block", () => {
		const game = newCareer([offer("shoal"), offer("breakwater")]);
		const facts = game.send("career.acceptOffer", {
			offerId: "offer-2026-0-shoal",
		});
		expect(facts.map(({ type }) => type)).toEqual([
			"career.offerAccepted",
			"career.offerExpired",
			"career.objectivesSet",
			"career.vacancyOpened",
			"career.managerLeft",
			"career.managerHired",
		]);
		expect(facts[0]).toMatchObject({
			offerId: "offer-2026-0-shoal",
			from: "forge",
			to: "shoal",
		});
		expect(facts[1]).toMatchObject({ offerId: "offer-2026-0-breakwater" });
		for (const fact of facts)
			expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		const career = careerOf(game);
		expect(career.team).toBe("shoal");
		expect(career.offers).toEqual([]);
		expect(game.season()?.season?.humanTeam).toBe("shoal");
		expect(game.query("career.overview", {})).toMatchObject({ team: "shoal" });
	});

	it("sets the new board's objectives for the new club", () => {
		const game = newCareer();
		const facts = game.send("career.acceptOffer", {
			offerId: "offer-2026-0-shoal",
		});
		const set = facts.find(({ type }) => type === "career.objectivesSet");
		// Nothing is played yet: Shoal's board asks what it would at creation.
		const { leagues } = game.query("career.teams", {
			content: "fictional",
		}) as { leagues: { teams: Record<string, unknown>[] }[] };
		const shoal = leagues[0]?.teams.find(({ id }) => id === "shoal");
		expect(set).toMatchObject({
			leagueRank: shoal?.leagueRank,
			leagueSize: shoal?.leagueSize,
			objectives: shoal?.objectives,
		});
		expect(careerOf(game).objectives).toEqual(set?.objectives);
		expect(careerOf(game).verdicts).toEqual([]);
	});

	it("gives a sacked user a club again: the season goes on with it", () => {
		const game = newCareer();
		withCareer(game, { sacked: { season: 2026, reason: "grave" } });
		const { day } = game.query("season.overview", {}) as { day: number };
		expect(game.attempt("season.playDay", { day })).toMatchObject(wrongAction);
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		expect(careerOf(game).sacked).toBeNull();
		expect(game.query("career.overview", {})).not.toHaveProperty("sacked");
		expect(game.attempt("season.playDay", { day, maxSeries: 1 })).toMatchObject(
			{ ok: true },
		);
	});

	it("starts a new board: the old club's seasons do not count (D10)", () => {
		const game = newCareer();
		withCareer(game, {
			history: [{ season: 2025, objectives: [{ id: "x", met: false }] }],
		});
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		expect(careerOf(game).history).toEqual([]);
	});
});

describe("C2 the career is kept", () => {
	it("keeps its id, content, season, day and series", () => {
		const game = newCareer();
		const before = careerOf(game);
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		const after = careerOf(game);
		expect(after.id).toBe(before.id);
		expect(after.set).toBe(before.set);
		expect(after.content).toBe(before.content);
		expect(after.versions).toEqual(before.versions);
		expect(after.records).toEqual(before.records);
		expect(game.query("season.overview", {})).toMatchObject({
			year: 2026,
			day,
		});
		const { humanTeam: _, ...season } = after.season.season ?? {};
		const { humanTeam: __, ...was } = before.season.season ?? {};
		expect(season).toEqual(was);
	});

	it("can go back to a club the user managed before", () => {
		const game = newCareer();
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		withCareer(game, { offers: [offer("forge", { offerId: "back" })] });
		const [accepted] = game.send("career.acceptOffer", { offerId: "back" });
		expect(accepted).toMatchObject({ from: "shoal", to: "forge" });
		expect(careerOf(game).team).toBe("forge");
	});
});

describe("C3 the old club's series", () => {
	it("waits for the user's series in play to end", () => {
		const game = newCareer();
		for (let guard = 0; !game.season()?.season?.pending; guard++) {
			if (guard > 50) throw new Error("Forge never plays");
			const { day } = game.query("season.overview", {}) as { day: number };
			game.send("season.playDay", { day });
		}
		const before = game.session();
		expect(
			game.attempt("career.acceptOffer", { offerId: "offer-2026-0-shoal" }),
		).toMatchObject(wrongAction);
		expect(game.session()).toBe(before);
	});
});

describe("C4 an offer is taken once", () => {
	it("answers offer-expired to an offer already taken", () => {
		const game = newCareer();
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		expect(
			game.attempt("career.acceptOffer", { offerId: "offer-2026-0-shoal" }),
		).toMatchObject(expired);
		expect(careerOf(game).team).toBe("shoal");
	});

	it("answers a retry of the same command with the same facts, once", () => {
		const { once, again } = sentTwice(
			newCareer([offer("shoal"), offer("breakwater")]),
			"career.acceptOffer",
		);
		expect(again.response).toEqual(once.response);
		expect(again.session.position).toBe(once.session.position);
		expect(again.session.state.career?.team).toBe("shoal");
	});

	it("answers offer-expired to an offer it does not know", () => {
		const game = newCareer();
		expect(
			game.attempt("career.acceptOffer", { offerId: "nope" }),
		).toMatchObject(expired);
		expect(
			game.attempt("career.declineOffer", { offerId: "nope" }),
		).toMatchObject(expired);
	});

	it("answers wrong-action before the career", () => {
		expect(
			careerCore().attempt("career.acceptOffer", { offerId: "nope" }),
		).toMatchObject(wrongAction);
	});
});

describe("C5 declining an offer", () => {
	it("removes the offer and keeps the club", () => {
		const game = newCareer([offer("shoal"), offer("breakwater")]);
		const facts = game.send("career.declineOffer", {
			offerId: "offer-2026-0-shoal",
		});
		expect(facts).toEqual([
			expect.objectContaining({
				type: "career.offerDeclined",
				offerId: "offer-2026-0-shoal",
			}),
		]);
		expect(careerFacts.schema.safeParse(facts[0]).success).toBe(true);
		expect(careerOf(game).team).toBe("forge");
		expect(careerOf(game).offers).toEqual([offer("breakwater")]);
	});

	it("answers a retry of the same command with the same facts, once", () => {
		const { once, again } = sentTwice(
			newCareer([offer("shoal"), offer("breakwater")]),
			"career.declineOffer",
		);
		expect(once.response).toMatchObject({ ok: true });
		expect(again.response).toEqual(once.response);
		expect(again.session.position).toBe(once.session.position);
		expect(again.session.state.career?.offers).toEqual([offer("breakwater")]);
	});

	it("keeps a sacked user waiting", () => {
		const game = newCareer();
		withCareer(game, { sacked: { season: 2026, reason: "grave" } });
		game.send("career.declineOffer", { offerId: "offer-2026-0-shoal" });
		expect(careerOf(game).sacked).toEqual({ season: 2026, reason: "grave" });
	});
});

describe("C7 a split already under way when the user arrives", () => {
	/**
	 * Shoal's board trust with its league's objective inherited and resolved
	 * as `met`, and one more objective per entry of `later`, resolved as it says.
	 */
	function trustWith(met: boolean, later: readonly boolean[] = []) {
		const game = newCareer();
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		const [league] = careerOf(game).objectives;
		if (league?.kind !== "placement") throw new Error("no league objective");
		const verdict = (objective: string, ok: boolean) => ({
			objective,
			met: ok,
			placement: ok ? 1 : 6,
		});
		withCareer(game, {
			objectives: [
				{ ...league, inherited: true },
				...later.map((_, index) => ({ ...league, id: `later-${index}` })),
			],
			verdicts: [
				verdict(league.id, met),
				...later.map((ok, index) => verdict(`later-${index}`, ok)),
			],
		});
		const { board } = game.query("career.overview", {}) as {
			board: {
				trust: number;
				steps: { delta: number; objectives: unknown[] }[];
			};
		};
		return board;
	}

	it("does not lower the trust when it is missed", () => {
		const board = trustWith(false);
		expect(board.trust).toBe(10000);
		expect(board.steps).toMatchObject([{ delta: 0, objectives: [] }]);
	});

	it("adds trust when it is met", () => {
		const board = trustWith(true);
		expect(board.steps).toMatchObject([{ objectives: [{ met: true }] }]);
		expect(board.steps[0]?.delta).toBeGreaterThan(0);
	});

	it("leaves the objectives of the splits after it as they count", () => {
		const missed = trustWith(false, [false]);
		expect(missed.trust).toBeGreaterThan(0);
		expect(missed.trust).toBeLessThan(10000);
		expect(trustWith(false, [false, false]).trust).toBe(0);
		expect(missed.steps).toMatchObject([
			{ objectives: [{ id: "later-0", met: false }] },
		]);
		const met = trustWith(true, [false]);
		expect(met.trust).toBeGreaterThan(missed.trust);
		expect(met.trust).toBeLessThan(10000);
	});

	it("treats the season's objective the same: missed, it takes no trust", () => {
		const game = newCareer();
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		withCareer(game, {
			objectives: [
				{ id: "qualify", kind: "qualify", to: ["worlds"], inherited: true },
			],
			verdicts: [{ objective: "qualify", met: false, qualified: null }],
		});
		const { board } = game.query("career.overview", {}) as {
			board: { trust: number };
		};
		expect(board.trust).toBe(10000);
		// The saved career keeps the mark.
		const { state } = game.session();
		const checked = checkSavedCareer(
			parseCareer({ content: careerContent(state), ...saveCareer(state) }),
		);
		expect(
			checked && readCareer(state.setup, checked, undefined).career?.objectives,
		).toEqual(careerOf(game).objectives);
	});

	it("marks no objective when nothing of the season is played", () => {
		const game = newCareer();
		game.send("career.acceptOffer", { offerId: "offer-2026-0-shoal" });
		expect(
			careerOf(game).objectives.filter((objective) => "inherited" in objective),
		).toEqual([]);
	});
});

describe("O11 an offer lapses on its day", () => {
	it("leaves the list once its day is played", () => {
		const game = newCareer();
		const { day } = game.query("season.overview", {}) as { day: number };
		withCareer(game, {
			offers: [offer("shoal", { expires: day }), offer("breakwater")],
		});
		const facts: Fact[] = [];
		// The day, Forge's series in it included, until the next one is due.
		for (let next = day; next === day; ) {
			const pending = game.season()?.season?.pending;
			facts.push(
				...(pending
					? game.send("season.simulateSeries", { series: pending })
					: game.send("season.playDay", { day })),
			);
			next = (game.query("season.overview", {}) as { day: number }).day;
		}
		expect(
			facts.filter(({ type }) => type === "career.offerExpired"),
		).toMatchObject([{ offerId: "offer-2026-0-shoal" }]);
		expect(careerOf(game).offers).toEqual([offer("breakwater")]);
	});
});

describe("the offers are saved with the career", () => {
	it("reads back the open offers and the seasons the reputation reads", () => {
		const game = newCareer();
		const records = [
			{ season: 2025, level: 5000, placement: 2, teams: 4, titles: [5000] },
		];
		withCareer(game, { records });
		const { state } = game.session();
		const saved = saveCareer(state);
		const checked = checkSavedCareer(
			parseCareer({ content: careerContent(state), ...saved }),
		);
		if (!checked) throw new Error("not a career this build writes");
		const back = readCareer(state.setup, checked, undefined).career;
		expect(back?.offers).toEqual([offer("shoal")]);
		expect(back?.records).toEqual(records);
	});
});
