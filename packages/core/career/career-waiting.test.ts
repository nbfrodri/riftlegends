import { careerFacts, careerViews } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import { stageKey } from "../competition/stage-model";
import { lazy } from "../test/lazy";
import type { Career } from "./career";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
	sackable,
} from "./career.fixtures";
import { toNextSeries } from "./continue.fixtures";
import { seasonInput, updateOffers } from "./offer-flow";
import { projectFacts } from "./projections";
import { reputationOf } from "./reputation";
import { reputationOfFacts, seasonRecords } from "./reputation-facts";
import { known, postsIn, STAFF, titleCoach } from "./staff-market.fixtures";
import { trajectory } from "./trajectory";

// Plan 14 §6.2, W1 to W5 (#1102): a sacked user waits for offers until the
// next season starts. The season goes on without them, «Continuar» stops at
// each offer, and with no club at the start of the season the career ends.

type Game = ReturnType<typeof careerCore>;
type SeasonFormats = NonNullable<Career["season"]["season"]>["formats"];

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

const change = (game: Game, over: Partial<Career>) => {
	const session = game.session();
	game.restore({
		...session,
		state: { ...session.state, career: { ...careerOf(game), ...over } },
	});
};

const rejected = (code: string) => ({ ok: false, error: { code } });

const vacancy = {
	offerId: "offer-2027-9-shoal",
	team: "shoal",
	expires: 900,
	kind: "vacancy",
} as const;

/** Plays the next day, or until the user's series if it comes first. */
/** Plays the next day with series, and the market's before it. */
const playDay = (game: Game) => {
	const facts = toNextSeries(game);
	const { day } = game.query("season.overview", {}) as { day: number };
	facts.push(...game.send("season.playDay", { day }));
	return facts;
};

/** A third split after the playoffs, a round robin of all four clubs. */
const withLastSplit = (formats: SeasonFormats): SeasonFormats => {
	type Stage = SeasonFormats[number]["stages"][number];
	const stagesOf = (stage: Stage): Stage[] => {
		const { id, window } = stage;
		if (id === "regular")
			return [{ ...stage, name: { split: "winter", stage: "regular" } }];
		return [
			{ ...stage, name: { split: "spring", stage: "playoffs" } },
			{
				id: "last",
				name: { split: "summer", stage: "regular" },
				window: { ...window, startWeek: 9 },
				entrants: { kind: "standing", stage: "regular", from: 1, to: 4 },
				play: { type: "roundRobin", size: 4, rounds: 1, bestOf: 1 },
			},
		];
	};
	return formats.map((format) => ({
		...format,
		stages: format.stages.flatMap(stagesOf),
	}));
};

/** The year before: Forge, at 0, misses its only objective by far. */
function badYear(content = forgeAt(0)) {
	const game = careerCore({ fictional: content });
	const facts = game.send("career.create", {
		team: "forge",
		content: "fictional",
		seed: 7,
	});
	facts.push(...playToTheEnd(game, "forge"));
	return { session: game.session(), facts };
}

/**
 * Forge misses every objective of the next year too. The second miss of three
 * sacks the user in 2027 as a repeated failure, with a whole split of Forge
 * still to play.
 */
function sackedMidSeason(
	year: ReturnType<typeof badYear>,
	before: (game: Game) => Fact[] = () => [],
) {
	const game = careerCore();
	game.restore(year.session);
	const facts = [...year.facts];
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	const { history, formats } = sackable(season.season.formats);
	// The season just played has no third split: its playoffs stand for it, so
	// its league is over and the year is a record of the user's.
	const { stages } = season.season;
	const at = (stage: string) => stageKey({ competition: "rift-league", stage });
	const last = stages.get(at("playoffs"));
	if (!last) throw new Error("no playoffs");
	const closed = {
		...season.season,
		formats: withLastSplit(formats),
		stages: new Map([...stages, [at("last"), last]]),
	};
	change(game, { season: { ...season, season: closed }, history });
	facts.push(...game.send("career.nextSeason", {}));
	change(game, { offers: [] });
	facts.push(...before(game));
	let block: Fact[] = [];
	while (!careerOf(game).sacked) {
		const pending = game.season()?.season?.pending;
		block = pending
			? game.send("season.simulateSeries", { series: pending })
			: playDay(game);
		facts.push(...block);
	}
	return { session: game.session(), facts, block };
}

/** Played once: a session is a value, and every test goes on from its own. */
const firstYear = lazy(() => badYear());
let played: ReturnType<typeof sackedMidSeason> | undefined;
function sacked() {
	played ??= sackedMidSeason(firstYear());
	const game = careerCore();
	game.restore(played.session);
	return { game, facts: [...played.facts], block: played.block };
}

/** Plays the rest of the season without the user. */
function playOn(game: Game) {
	const facts: Fact[] = [];
	while (
		(game.query("season.overview", {}) as { day: number | null }).day !== null
	)
		facts.push(...playDay(game));
	return facts;
}

let rest: { session: ReturnType<Game["session"]>; facts: Fact[] } | undefined;
/** The final stop of the season the user was sacked in. */
function atTheEnd() {
	if (!rest) {
		const { game, facts } = sacked();
		facts.push(...playOn(game));
		rest = { session: game.session(), facts };
	}
	const game = careerCore();
	game.restore(rest.session);
	return { game, facts: [...rest.facts] };
}

// Two seasons are too much for the first test that needs them: a hook a part.
beforeAll(() => {
	firstYear();
});
beforeAll(() => {
	sacked();
});
beforeAll(() => {
	atTheEnd();
});

/** The next preseason, with the seed of the closed season as given. */
function preseason(seed: number) {
	const { game, facts } = atTheEnd();
	const { season } = careerOf(game);
	if (!season.season) throw new Error("no season");
	change(game, { season: { ...season, season: { ...season.season, seed } } });
	const next = game.send("career.nextSeason", {});
	facts.push(...next);
	return { game, facts, next };
}

/** The first preseason for which `wanted` holds of its number of offers. */
function preseasonWith(wanted: (offers: number) => boolean) {
	for (let seed = 1; seed < 50; seed++) {
		const found = preseason(seed);
		if (wanted(careerOf(found.game).offers.length)) return found;
	}
	throw new Error("no such preseason");
}

describe("W1 the wait starts with the sacking", () => {
	it("says until when, in the block of the sacking", () => {
		const { block } = sacked();
		const types = block.map(({ type }) => type);
		const waiting = block.filter(
			({ type }) => type === "career.waitingStarted",
		);
		expect(waiting).toMatchObject([{ until: 2028 }]);
		expect(careerFacts.schema.safeParse(waiting[0]).success).toBe(true);
		expect(types.indexOf("career.waitingStarted")).toBeGreaterThan(
			types.indexOf("career.sacked"),
		);
	});

	it("leaves the user without a next series", () => {
		const { game } = sacked();
		expect(game.query("career.overview", {})).toMatchObject({
			sacked: { season: 2027 },
			next: null,
		});
	});
});

describe("W2 «Continuar» stops at each offer", () => {
	it("refuses to play or to close the season until every offer is answered", () => {
		for (const { game, kind, payload } of [
			{ game: sacked().game, kind: "season.playDay", payload: undefined },
			{ game: atTheEnd().game, kind: "career.nextSeason", payload: {} },
		]) {
			change(game, { offers: [vacancy] });
			const { day } = game.query("season.overview", {}) as { day: number };
			expect(game.attempt(kind, payload ?? { day })).toMatchObject(
				rejected("wrong-action"),
			);
			game.send("career.declineOffer", { offerId: vacancy.offerId });
			expect(game.attempt(kind, payload ?? { day })).toMatchObject({
				ok: true,
			});
		}
	});

	it("lets the user take the offer and play on with the new club", () => {
		const { game } = sacked();
		change(game, { offers: [vacancy] });
		game.send("career.acceptOffer", { offerId: vacancy.offerId });
		expect(careerOf(game)).toMatchObject({
			team: "shoal",
			sacked: null,
			waitingSince: null,
		});
		expect(game.season()?.season?.humanTeam).toBe("shoal");
	});

	it("gets worse offers the longer the wait (O13)", () => {
		const { game } = sacked();
		// The best of reputations: on the day of the sacking, any club may offer.
		const best = { level: 10000, placement: 1, teams: 4, titles: [10000] };
		const records = [2024, 2025, 2026].map((season) => ({ season, ...best }));
		const career = { ...careerOf(game), records };
		const { season } = career.season;
		if (!season || career.waitingSince === null) throw new Error("not waiting");
		const clubs = [...season.graph.teams.keys()];
		const offered = (waitingSince: number) =>
			updateOffers({ ...career, waitingSince }, career.season, clubs).offers
				.length;
		expect(offered(career.waitingSince)).toBe(3);
		expect(offered(career.waitingSince - 100)).toBeLessThan(3);
	});
});

describe("W4 the season goes on without the user", () => {
	it("plays the old club's series as the AI's and gives no more verdicts", () => {
		const { game, block } = sacked();
		expect(careerOf(game).sacked).toMatchObject({ reason: "repeated" });
		expect(game.season()?.season?.pending).toBeUndefined();
		const facts = playOn(game);
		// The club plays on: its series of the last split are the AI's.
		const own = facts.filter(
			({ type, teams }) =>
				type === "competition.seriesRecorded" &&
				(teams as string[]).includes("forge"),
		);
		expect(own).toHaveLength(3);
		expect(facts.some(({ type }) => type === "competition.seriesPending")).toBe(
			false,
		);
		expect(
			[...block, ...facts].filter(
				({ type }) => type === "career.objectiveResolved",
			),
		).toHaveLength(1);
		expect(facts.some(({ type }) => type === "competition.stageFinished")).toBe(
			true,
		);
	});

	it("gives the user nothing of what the club does after the sacking", () => {
		const before = sacked();
		const own = seasonRecords(before.facts);
		expect(careerOf(before.game).records).toEqual(own);
		expect(own.map(({ season }) => season)).toEqual([2026]);
		const { game, facts } = atTheEnd();
		// Its league is over: the season is a record of the manager it hired.
		const { season } = careerOf(game).season;
		if (!season) throw new Error("no season");
		expect(reputationOf([], seasonInput(season), "forge").seasons).toBe(1);
		expect(reputationOfFacts(facts)).toEqual(reputationOfFacts(before.facts));
		facts.push(...game.send("career.nextSeason", {}));
		expect(careerOf(game).records).toEqual(own);
		expect(seasonRecords(facts)).toEqual(own);
	});

	it("shows that same reputation in career.overview (#1104)", () => {
		const { game, facts } = atTheEnd();
		const { reputation } = game.query("career.overview", {}) as {
			reputation: { value: number; seasons: number };
		};
		const { value, seasons } = reputationOfFacts(facts);
		expect(reputation).toMatchObject({ value, seasons });
	});

	it("draws the offers with the reputation of the day of the sacking", () => {
		const offered = (standing: "first" | "last") => {
			const { game } = sacked();
			const { season } = careerOf(game).season;
			if (!season) throw new Error("no season");
			// The league ends after the sacking, with the old club there.
			const teams = [...season.graph.teams.keys()].filter((t) => t !== "forge");
			const order =
				standing === "first" ? ["forge", ...teams] : [...teams, "forge"];
			const stages = new Map(season.stages);
			for (const { id: competition, stages: all } of season.formats)
				for (const { id: stage } of all) {
					const key = stageKey({ competition, stage });
					const progress = season.stages.get(key);
					const rows = order.map((team, i) => ({ team, rank: i + 1 }));
					stages.set(key, {
						...progress,
						done: true,
						standings: { ...progress?.standings, rows },
					} as never);
				}
			const club = { ...careerOf(game), records: [] };
			return updateOffers(
				club,
				{ ...club.season, season: { ...season, stages } },
				teams,
			).offers.length;
		};
		expect(offered("first")).toBe(offered("last"));
	});

	it("opens the preseason without a club nor objectives, and draws its offers", () => {
		const { game, next } = preseasonWith((offers) => offers > 0);
		const created = next.find(({ type }) => type === "season.created");
		expect(created).toMatchObject({ year: 2028 });
		expect(created).not.toHaveProperty("humanTeam");
		expect(next.some(({ type }) => type === "career.objectivesSet")).toBe(
			false,
		);
		expect(careerOf(game)).toMatchObject({ objectives: [], verdicts: [] });
		expect(careerOf(game).offers.every(({ team }) => team !== "forge")).toBe(
			true,
		);
	});

	it("keeps the club out of the trajectory until the user takes another", () => {
		const { game, facts } = preseasonWith((offers) => offers > 0);
		const [offer] = careerOf(game).offers;
		const stints = () => {
			const { rows } = projectFacts(null, facts as never);
			return trajectory(rows).stints.map(({ year, team, sacked }) => ({
				year,
				team,
				sacked: sacked !== null,
			}));
		};
		const before = [
			{ year: 2026, team: "forge", sacked: false },
			{ year: 2027, team: "forge", sacked: true },
		];
		expect(stints()).toEqual(before);
		facts.push(...game.send("career.acceptOffer", { offerId: offer?.offerId }));
		expect(stints()).toEqual([
			...before,
			{ year: 2028, team: offer?.team, sacked: false },
		]);
	});
});

describe("W3 the career ends with no club when the season starts", () => {
	it("refuses a day that is not the next one, as in any season", () => {
		const { game } = preseasonWith((offers) => offers === 0);
		const { day } = game.query("season.overview", {}) as { day: number };
		for (const wrong of [day + 1, 1000])
			expect(game.attempt("season.playDay", { day: wrong })).toEqual({
				ok: false,
				error: { code: "wrong-action", params: { expected: day } },
			});
		expect(careerOf(game).ended).toBeNull();
	});

	it("ends after a preseason without offers, and then takes no command", () => {
		const { game } = preseasonWith((offers) => offers === 0);
		// The market's days of November to January are still theirs (#1741).
		const rested = toNextSeries(game);
		expect(
			rested.filter(({ type }) => type === "career.dayReached"),
		).not.toEqual([]);
		expect(careerOf(game).ended).toBeNull();
		const { day } = game.query("season.overview", {}) as { day: number };
		const facts = game.send("season.playDay", { day });
		expect(facts).toMatchObject([
			{ type: "career.ended", reason: "unemployed" },
		]);
		expect(careerFacts.schema.safeParse(facts[0]).success).toBe(true);
		expect(game.season()?.season?.records.size).toBe(0);
		expect(game.query("career.overview", {}).ended).toBe("unemployed");
		for (const [kind, payload] of [
			["season.playDay", { day }],
			["season.simulateSeries", { series: "any" }],
			["draft.ai", {}],
			["career.nextSeason", {}],
			[
				"career.create",
				{ team: "forge", content: "fictional", seed: 7, sacking: true },
			],
			["career.enableSacking", {}],
			["career.acceptOffer", { offerId: "any" }],
			["career.declineOffer", { offerId: "any" }],
			[
				"staff.assign",
				{ team: "forge", post: { role: "headCoach" }, person: null },
			],
		] as const)
			expect(game.attempt(kind, payload)).toMatchObject(
				rejected("career-ended"),
			);
	});

	it.each([0, 1, 2, 3])(
		"ends or goes on by the user's answers, with any seed (offer %i)",
		async (accepted) => {
			await fc.assert(
				fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), (seed) => {
					const { game } = preseason(seed);
					const { offers } = careerOf(game);
					const taken = offers[accepted];
					for (const { offerId } of offers.slice(0, accepted))
						game.send("career.declineOffer", { offerId });
					if (taken)
						game.send("career.acceptOffer", { offerId: taken.offerId });
					const facts = playDay(game);
					expect(facts.some(({ type }) => type === "career.ended")).toBe(
						!taken,
					);
					expect(careerOf(game).ended).toBe(taken ? null : "unemployed");
				}),
				{ numRuns: 7 },
			);
		},
	);
});

describe("the open offers (#1104)", () => {
	it("are listed with their club's league, place and language", () => {
		const { game } = sacked();
		expect(game.query("career.offers", {})).toEqual([]);
		change(game, { offers: [vacancy] });
		const view = game.query("career.offers", {});
		expect(careerViews.offers.safeParse(view).success).toBe(true);
		const team = game.season()?.season?.graph.teams.get("shoal");
		const { expires, ...offered } = vacancy;
		expect(view).toEqual([
			{
				...offered,
				// It lapses as the day it expires comes.
				until: expires - 1,
				competition: "rift-league",
				region: team?.region,
				language: team?.region,
				languagePenalty: false,
				leagueRank: expect.any(Number),
				leagueSize: 4,
				// Shoal has a manager still: what its card says of them (plan 52, M5).
				board: game.query("career.manager", { team: "shoal" }).board,
			},
		]);
	});
});

describe("W5 a career read back is where it was (#1105)", () => {
	const same = (game: Game, facts: readonly Fact[]) => {
		const back = reread(game.session().state, facts);
		const { setup: _, ...live } = game.session().state;
		const { setup: __, ...read } = back;
		expect(read.career?.waitingSince).toBe(live.career?.waitingSince);
		expect(read.career?.ended).toBe(live.career?.ended);
		expect(read.career?.offers).toEqual(live.career?.offers);
		expect(read.career?.managers).toEqual(live.career?.managers);
		expect(read.career?.aiBoards).toEqual(live.career?.aiBoards);
		expect(read.career?.season.season?.humanTeam).toBe(
			live.career?.season.season?.humanTeam,
		);
	};

	it("waiting, and once ended", () => {
		const waiting = sacked();
		expect(careerOf(waiting.game).waitingSince).not.toBeNull();
		same(waiting.game, waiting.facts);
		const { game, facts } = preseasonWith((offers) => offers === 0);
		same(game, facts);
		facts.push(...playDay(game));
		expect(careerOf(game).ended).toBe("unemployed");
		same(game, facts);
	});

	it("reads a career sacked before the wait existed: its season has no user", () => {
		const { game } = sacked();
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		change(game, {
			season: {
				...season,
				season: { ...season.season, humanTeam: "forge", pending: "x" },
			},
		});
		const old = game.session().state;
		game.restore({
			...game.session(),
			state: reread(old, []),
		});
		expect(careerOf(game).waitingSince).toBeNull();
		expect(game.season()?.season).toMatchObject({
			humanTeam: undefined,
			pending: undefined,
		});
		const reopened = game.session();
		change(game, { offers: [vacancy] });
		expect(
			game.attempt("career.acceptOffer", { offerId: vacancy.offerId }),
		).toMatchObject({ ok: true });
		game.restore(reopened);
		expect(
			playOn(game).some(({ type }) => type === "competition.seriesPending"),
		).toBe(false);
	});

	it("keeps the tenure of the manager hired at the sacking, taking an offer a season later", () => {
		const { game, facts } = preseasonWith((offers) => offers > 0);
		const [offer] = careerOf(game).offers;
		facts.push(...game.send("career.acceptOffer", { offerId: offer?.offerId }));
		const manager = () =>
			careerOf(game).managers.find(({ team }) => team === "forge");
		const hired = manager();
		expect(hired?.since).toBe(2027);
		// What the store hands over: from the start of the last closed season.
		const from = (year: number) =>
			facts.slice(
				facts.findIndex(
					(fact) => fact.type === "season.created" && fact.year === year,
				),
			);
		const back = reread(game.session().state, from(2027)).career;
		expect(back?.managers).toEqual(careerOf(game).managers);
		// A season later the sacking is out of what it hands over.
		// One objective for the season: a lone miss does not sack that manager.
		const { season } = careerOf(game);
		if (!season.season) throw new Error("no season");
		const formats = structuredClone(season.season.formats);
		for (const { stages } of formats)
			for (const stage of stages) delete stage.name;
		change(game, {
			season: { ...season, season: { ...season.season, formats } },
		});
		facts.push(...playToTheEnd(game, offer?.team ?? ""));
		facts.push(...game.send("career.nextSeason", {}));
		expect(manager()).toMatchObject({ id: hired?.id, since: 2027 });
		const later = reread(game.session().state, from(2028)).career;
		expect(later?.managers).toEqual(careerOf(game).managers);
		expect(later?.aiBoards).toEqual(careerOf(game).aiBoards);
		// Nor does a move restart the board of a manager from an earlier season.
		// The user's own wait never lasts that long, so this one is made up.
		const board = careerOf(game).aiBoards.get("forge");
		expect(board?.previous).toMatchObject({ season: 2028 });
		const moved = from(2028).map((fact) =>
			fact.type === "season.created" && fact.year === 2029
				? { ...fact, humanTeam: undefined }
				: fact,
		);
		moved.push({
			type: "career.offerAccepted",
			position: game.session().position,
			offerId: "late",
			from: "forge",
			to: "shoal",
		});
		expect(
			reread(game.session().state, moved).career?.aiBoards.get("forge"),
		).toEqual(board);
	});
});

it("a sacked user leaves the staff's posts to the club's AI (#1941)", () => {
	const content = forgeAt(0)();
	const { session, facts, block } = sackedMidSeason(
		badYear(() => ({
			...content,
			match: { ...content.match, staff: [...STAFF] },
		})),
		(game) => {
			// Room for the new wage: those of the players extended a year went up
			// (#1618).
			change(game, {
				contracts: careerOf(game).contracts.map((contract) =>
					"player" in contract ? { ...contract, salary: 60_000 } : contract,
				),
			});
			return [
				...game.send("staff.release", { staff: "ana" }),
				...game.send("staff.assign", {
					team: "forge",
					post: { role: "headCoach" },
					person: "cy",
				}),
				// The renewal forgets the posts held before it, not today's.
				...[1, 400_000].flatMap((salary) =>
					game.send("staff.offer", { staff: "cy", salary, years: 3 }),
				),
			];
		},
	);
	known(block);
	const day = block.find(({ type }) => type === "career.waitingStarted")?.day;
	expect(day).toBeGreaterThan(0);
	expect(block.find(({ type }) => type === "staff.assigned")).toMatchObject({
		day,
	});
	const game = { ...careerCore(), told: facts };
	game.restore(session);
	const coaches = () => [
		postsIn(game, "forge").headCoach,
		titleCoach(game, "forge"),
	];
	expect(coaches()).toEqual(["bo", "bo"]);
	expect(careerOf(game).tenures.get("cy")?.posts).toContain("headCoach");
	change(game, { offers: [vacancy] });
	const { offerId } = vacancy;
	facts.push(...game.send("career.acceptOffer", { offerId }));
	expect(coaches()).toEqual(["bo", "bo"]);
});
