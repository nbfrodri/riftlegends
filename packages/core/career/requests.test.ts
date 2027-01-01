import {
	careerViews,
	marketFacts,
	type PlayerPersonality,
	type PlayerRequest,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
	type Fact,
	noPackagedContent,
	playToTheEnd,
	reread,
	sackable,
} from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketCareer,
	marketOf,
	offerBy,
	onDay,
	playDay,
	sign,
	teamOf,
} from "./market.fixtures";
import { playerIn, situationOf } from "./market-people";
import { opinionsOf, outlookOf } from "./market-views.fixtures";
import { benchedIn } from "./request-thresholds";
import { outlook, withMarket } from "./request-wishes";
import { askInPreseason, followRequests } from "./requests";

// Plan 17, R1 to R4 (#1618): what the players of the user's club ask for.

type Id = PlayerRequest["player"];
const TOP = "forge-top" as Id;
const SUB = "forge-sub" as Id;
const wrong = { ok: false, error: { code: "wrong-action", params: {} } };

const seasons = new Map<string, ReturnType<MarketGame["session"]>>();
/**
 * A career at the final stop of 2026, everyone signed until 2028
 * and only the tops paid what they are worth: no test runs out of wage room. Each personality's season is played once.
 */
function atTheEnd(personality: PlayerPersonality = "balanced") {
	const game = marketCareer({ personality });
	const done = seasons.get(personality);
	if (done) game.restore(done);
	else {
		playToTheEnd(game, "forge");
		change(game, {
			contracts: careerOf(game).contracts.map((contract) => ({
				...contract,
				untilSeason: 2028,
				...("player" in contract &&
					!/-(top|sub)$/.test(contract.player) && {
						salary: 20_000 as typeof contract.salary,
					}),
			})),
		});
		seasons.set(personality, game.session());
	}
	return game;
}

const opening = (game: MarketGame) => game.send("career.nextSeason", {});
/** Everyone's team but the substitute's, who would ask to play. */
const asked = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "player.requested")
		.map(({ player, kind }) => [player, kind]);
const ended = (facts: readonly Fact[]) =>
	facts
		.filter(({ type }) => type === "player.requestResolved")
		.map(({ player, kind, answer }) => [player, kind, answer]);
const marketNow = (game: MarketGame) => careerOf(game).market;
const answer = (game: MarketGame, player: string, reply: string) =>
	game.send("market.answerRequest", { player, answer: reply });
const met = (game: MarketGame, player: string) => {
	const state = marketOf(game);
	const found = playerIn(state, player as Id);
	return found && situationOf(state, found, "forge", 0).current?.requestsMet;
};
/** Those of the user's club; the AI ones answer theirs by themselves (#1763). */
const requestsOfForge = (game: MarketGame) =>
	marketNow(game).requests.filter(({ player }) => player.startsWith("forge-"));
/** Four weeks after 2027 opens, on 17 November. */
const LAPSES = -45 + 28;
/** The preseason of 2027 with the contract of the top in its last season. */
function lastYear(personality?: PlayerPersonality) {
	const game = atTheEnd(personality);
	sign(game, TOP, { untilSeason: 2027 });
	return { game, facts: opening(game) };
}
/** The preseason of 2027 with the top unsettled, so he wants out. */
function unhappy() {
	const game = atTheEnd();
	change(game, { market: { ...marketNow(game), unsettled: [TOP] } });
	return { game, facts: opening(game) };
}
const low = { player: TOP, fee: 0, salary: 20_000, years: 3 };
/** Renews the top for what he asks. */
function renew(game: MarketGame) {
	const salary = answersIn(game.send("market.offer", low)).at(-1)?.ask;
	return game.send("market.offer", { ...low, salary });
}

describe("asking to renew (R1)", () => {
	it("in the last season of his contract, with what weighs in it", () => {
		const { game, facts } = lastYear();
		expect(asked(facts)).toContainEqual([TOP, "renew"]);
		const fact = facts.find(
			({ type, player }) => type === "player.requested" && player === TOP,
		);
		expect(marketFacts.schema.safeParse(fact).error).toBeUndefined();
		expect(fact?.components).toHaveLength(6);
		expect(fact?.until).toBe(LAPSES);
		expect(marketNow(game).requests).toContainEqual({
			player: TOP,
			kind: "renew",
			window: 0,
			until: LAPSES,
			status: "open",
		});
	});

	it("shows on the home until it is answered", () => {
		const { game } = lastYear();
		const shown = () => {
			const view = careerViews.overview.parse(
				game.query("career.overview", {}),
			);
			return view.requests ?? [];
		};
		expect(shown()).toContainEqual({
			player: TOP,
			handle: "Emberjaw",
			kind: "renew",
			until: LAPSES,
		});
		answer(game, TOP, "reject");
		expect(shown().map(({ player }) => player)).not.toContain(TOP);
	});

	it("not with another season left, nor in the career's first preseason", () => {
		expect(asked(opening(atTheEnd()))).not.toContainEqual([TOP, "renew"]);
		expect(marketNow(marketCareer()).requests).toEqual([]);
	});

	it("is met by renewing him, never by saying so", () => {
		const { game } = lastYear();
		expect(
			game.attempt("market.answerRequest", { player: TOP, answer: "accept" }),
		).toEqual(wrong);
		const facts = renew(game);
		expect(contractIn(game, TOP)?.untilSeason).toBe(2029);
		expect(ended(facts)).toEqual([[TOP, "renew", "accept"]]);
		expect(met(game, TOP)).toBe(1);
	});

	it("is not met by a renewal that ends with his contract (#1617)", () => {
		const { game } = lastYear();
		const { requests } = marketNow(game);
		const short = { ...low, salary: 900_000, years: 1 };
		const refused = {
			ok: false,
			error: { code: "invalid-command", params: { path: "years" } },
		};
		expect(game.attempt("market.offer", short)).toEqual(refused);
		expect(marketNow(game).requests).toEqual(requests);
		expect(ended(renew(game))).toEqual([[TOP, "renew", "accept"]]);
		// Nor does an AI club renew like that (#1619).
		sign(game, "shoal-top", { untilSeason: 2027 });
		expect(() =>
			offerBy(game, { ...short, from: "shoal", player: "shoal-top" as Id }),
		).toThrow("years");
	});

	it("is not met by an offer he does not take", () => {
		const { game } = lastYear();
		const facts = game.send("market.offer", low);
		expect(ended(facts)).toEqual([]);
	});

	it("waits for its answer before asking for anything else", () => {
		const { game } = lastYear();
		change(game, { market: { ...marketNow(game), unsettled: [TOP] } });
		const { day } = game.query("season.overview", {});
		expect(asked(game.send("season.playDay", { day }))).toEqual([]);
	});

	it("comes back the next season, whatever was said in the last", () => {
		const game = atTheEnd();
		sign(game, TOP, { untilSeason: 2027 });
		change(game, {
			market: {
				...marketNow(game),
				requests: [
					{
						player: TOP,
						kind: "renew",
						window: 0,
						until: 27,
						status: "refused",
					},
				],
			},
		});
		expect(asked(opening(game))).toContainEqual([TOP, "renew"]);
	});

	it.each([
		["balanced", 1],
		["loyal", 2],
	] as const)("weighs his years and treatment (%s)", (personality, weight) => {
		const game = atTheEnd(personality);
		sign(game, TOP, { untilSeason: 2027 });
		change(game, {
			market: {
				...marketNow(game),
				joined: { [TOP]: 2024 },
				treatment: { [TOP]: 2 },
			},
		});
		const fact = opening(game).find(({ player }) => player === TOP);
		// Three seasons at the club, and two requests met.
		expect(fact?.components).toContainEqual({
			factor: "loyalty",
			weight,
			points: 5 * weight,
		});
	});

	it("is asked once a season", () => {
		const { game } = lastYear();
		answer(game, TOP, "reject");
		expect(askInPreseason(careerOf(game), marketOf(game).season).facts).toEqual(
			[],
		);
	});
});

describe("asking to play more (R2)", () => {
	it("whoever sat out the last split asks, and its starter does not", () => {
		const facts = opening(atTheEnd());
		expect(asked(facts)).toEqual([[SUB, "minutes"]]);
	});

	it("counts who played, not who starts today", () => {
		// The two tops swap places after the season.
		const game = atTheEnd();
		const { season } = marketOf(game);
		const swapped = season.content.content.players.map((player) =>
			player.id === TOP || player.id === SUB
				? { ...player, sub: player.id === TOP }
				: player,
		);
		const content = {
			...season.content,
			content: { ...season.content.content, players: swapped },
		};
		const { season: session } = careerOf(game);
		const career = {
			...careerOf(game),
			season: { ...session, season: { ...season, content } },
		};
		expect(askInPreseason(career, season).facts).toEqual([]);
	});

	it("is not met by renewing him, and waits for his place", () => {
		const game = atTheEnd();
		opening(game);
		const offer = { ...low, player: SUB };
		const { ask } = answersIn(game.send("market.offer", offer)).at(-1) ?? {};
		const facts = game.send("market.offer", { ...offer, salary: ask });
		expect(contractIn(game, SUB)?.untilSeason).toBe(2029);
		expect(ended(facts)).toEqual([]);
	});

	it("is met once he starts", () => {
		const game = atTheEnd();
		opening(game);
		game.move({
			type: "market.transferred",
			player: TOP,
			from: "forge",
			to: "shoal",
			fee: 0,
		});
		const facts = playDay(game);
		expect(ended(facts)).toEqual([[SUB, "minutes", "accept"]]);
		expect(met(game, SUB)).toBe(1);
	});

	it.each([
		["competitor", "minutes"],
		["balanced", "renew"],
		["loyal", "renew"],
	] as const)("%s, in his last season too, asks to %s", (personality, kind) => {
		const game = atTheEnd(personality);
		sign(game, SUB, { untilSeason: 2027 });
		const facts = opening(game);
		expect(asked(facts).filter(([player]) => player === SUB)).toEqual([
			[SUB, kind],
		]);
	});
});

describe("asking to leave (R3)", () => {
	it("whoever sees too little in his club asks, before anything else", () => {
		// Refused time and again, his salary is what still keeps him.
		const [request] = lastYear().facts.filter(({ player }) => player === TOP);
		const components = (request?.components ?? []) as { points: number }[];
		const utility = components.reduce((sum, { points }) => sum + points, 0);
		const kindFor = (salary?: number) => {
			const game = atTheEnd();
			sign(game, TOP, { untilSeason: 2027, ...(salary && { salary }) });
			change(game, {
				market: { ...marketNow(game), treatment: { [TOP]: 8 - utility } },
			});
			return asked(opening(game)).find(([player]) => player === TOP)?.[1];
		};
		expect(kindFor()).toBe("renew");
		expect(kindFor(1_000)).toBe("leave");
	});

	it("not in the season he joined", () => {
		const { game } = unhappy();
		const session = game.session();
		const { market } = careerOf(game);
		const again = { ...market, requests: [], unsettled: [TOP] };
		change(game, { market: again });
		expect(asked(playDay(game))).toEqual([[TOP, "leave"]]);
		game.restore(session);
		change(game, { market: { ...again, joined: { [TOP]: 2027 } } });
		expect(asked(playDay(game))).toEqual([]);
	});

	it("at once, when he is denied a move he wanted (N4)", () => {
		const low = { from: "shoal", player: TOP, fee: 1_000, years: 2 };
		const game = marketCareer();
		for (const role of ["mid", "bot", "support"])
			sign(game, `shoal-${role}`, { salary: 20_000 });
		const probe = game.session();
		const ask = answersIn(offerBy(game, { ...low, salary: 20_000 } as never));
		game.restore(probe);
		const salary = ask.at(-1)?.ask ?? 20_000;
		offerBy(game, { ...low, salary } as never);
		const offerId = careerOf(game).market.negotiations[0]?.offerId;
		const facts = game.send("market.answer", { offerId, answer: "reject" });
		expect(marketNow(game).unsettled).toEqual([TOP]);
		expect(asked(facts)).toEqual([[TOP, "leave"]]);
	});

	it("is met by putting him up for sale, and he asks no more", () => {
		const { game } = unhappy();
		const facts = answer(game, TOP, "accept");
		expect(facts).toMatchObject([
			{ type: "player.requestResolved", kind: "leave", answer: "accept" },
			{ type: "market.listed", player: TOP, listed: true },
		]);
		expect(marketNow(game).listed).toEqual([TOP]);
		expect(met(game, TOP)).toBe(1);
		change(game, {
			market: { ...marketNow(game), requests: [], unsettled: [TOP] },
		});
		expect(asked(playDay(game))).toEqual([]);
	});

	it("is met as well by putting him up for sale without answering", () => {
		const { game } = unhappy();
		const facts = game.send("market.setListed", { player: TOP, listed: true });
		expect(ended(facts)).toEqual([[TOP, "leave", "accept"]]);
		expect(met(game, TOP)).toBe(1);
		expect(marketNow(game).listed).toEqual([TOP]);
	});

	it("stays when someone signs again as staff, not as a player (#1941)", () => {
		const { game } = unhappy();
		const before = careerOf(game);
		const signed = contractIn(game, TOP);
		if (!signed) throw new Error("no contract");
		const { player: staff, ...terms } = signed;
		change(game, {
			contracts: [...before.contracts, { ...terms, staff } as never],
		});
		expect(followRequests(before, careerOf(game)).facts).toEqual([]);
	});

	it("goes with a renewal, which also takes him off the market", () => {
		const { game } = unhappy();
		expect(ended(renew(game))).toEqual([[TOP, "leave", "withdrawn"]]);
		const listed = unhappy().game;
		answer(listed, TOP, "accept");
		renew(listed);
		expect(marketNow(listed).listed).toEqual([]);
	});
});

describe("taking him off the market (#1886)", () => {
	const breaks = (game: MarketGame) =>
		outlookOf(game, TOP).actions.sell?.breaks;

	it("says it breaks the promise made to him, until the next window", () => {
		const { game } = unhappy();
		expect(breaks(game)).toBeUndefined();
		answer(game, TOP, "accept");
		// He is unsettled already: there is no more to lose than his trust.
		expect(breaks(game)).toBe("remembers");
		change(game, { market: { ...marketNow(game), unsettled: [] } });
		expect(breaks(game)).toBe("upsets");
		const requests = marketNow(game).requests.map((request) => ({
			...request,
			window: request.window - 1,
		}));
		change(game, { market: { ...marketNow(game), requests } });
		expect(breaks(game)).toBeUndefined();
	});

	it("breaks none with whoever did not ask", () => {
		const { game } = unhappy();
		game.send("market.setListed", { player: "forge-mid", listed: true });
		expect(outlookOf(game, "forge-mid").actions.sell).not.toHaveProperty(
			"breaks",
		);
	});
});

describe("a request refused (R4)", () => {
	it("costs his attachment, and to leave, unsettles him", () => {
		const { game } = lastYear();
		expect(ended(answer(game, TOP, "reject"))).toEqual([
			[TOP, "renew", "reject"],
		]);
		expect(met(game, TOP)).toBe(-1);
		expect(marketNow(game).unsettled).toEqual([]);
		const other = unhappy().game;
		change(other, { market: { ...marketNow(other), unsettled: [] } });
		answer(other, TOP, "reject");
		expect(met(other, TOP)).toBe(-1);
		expect(marketNow(other).unsettled).toEqual([TOP]);
	});

	it("is refused only once", () => {
		const { game } = lastYear();
		answer(game, TOP, "reject");
		expect(
			game.attempt("market.answerRequest", { player: TOP, answer: "reject" }),
		).toEqual(wrong);
		expect(
			game.attempt("market.answerRequest", {
				player: "shoal-top",
				answer: "reject",
			}),
		).toEqual(wrong);
	});

	it("does not come back in the same window", () => {
		const { game } = unhappy();
		expect(asked(answer(game, TOP, "reject"))).toEqual([]);
		expect(asked(playDay(game))).toEqual([]);
	});

	it("nobody answering by the last day is the same as no", () => {
		const { game } = unhappy();
		change(game, { market: { ...marketNow(game), unsettled: [] } });
		const before = careerOf(game);
		onDay(game, LAPSES);
		expect(followRequests(before, careerOf(game)).facts).toEqual([]);
		onDay(game, LAPSES + 1);
		const { career, facts } = followRequests(before, careerOf(game));
		expect(ended(facts as Fact[])).toContainEqual([TOP, "leave", "expired"]);
		change(game, { market: career.market });
		expect(marketNow(game).unsettled).toEqual([TOP]);
		expect(met(game, TOP)).toBe(-1);
	});

	it("nor does it survive the season", () => {
		const { game } = lastYear();
		change(game, {
			market: {
				...marketNow(game),
				requests: marketNow(game).requests.map((r) => ({ ...r, until: 999 })),
			},
		});
		playToTheEnd(game, "forge");
		expect(ended(opening(game))).toContainEqual([TOP, "renew", "expired"]);
	});
});

describe("whoever leaves the user's club", () => {
	it("no longer asks, and forgets how it treated him", () => {
		const { game } = unhappy();
		change(game, {
			market: { ...marketNow(game), treatment: { [TOP]: -1 }, listed: [TOP] },
		});
		game.move({
			type: "market.transferred",
			player: TOP,
			from: "forge",
			to: "shoal",
			fee: 0,
		});
		const facts = playDay(game);
		expect(ended(facts)).toContainEqual([TOP, "leave", "withdrawn"]);
		expect(marketNow(game).treatment).not.toHaveProperty(TOP);
		expect(marketNow(game).listed).toEqual([]);
	});

	it("neither do the players of a club the user leaves", () => {
		const { game } = unhappy();
		const offer = {
			offerId: "o1",
			team: "shoal",
			expires: 40,
			kind: "vacancy",
		};
		change(game, { offers: [offer] as never });
		const facts = game.send("career.acceptOffer", { offerId: "o1" });
		expect(ended(facts)).toContainEqual([TOP, "leave", "withdrawn"]);
		// He still wants out, and asks who manages the club now (#1763).
		expect(requestsOfForge(game)).toEqual([
			expect.objectContaining({ player: TOP, status: "met" }),
		]);
	});

	it("neither does anyone once the user is sacked", () => {
		const { game } = unhappy();
		change(game, {
			offers: [],
			sacked: { season: 2027, reason: "trust" } as never,
			waitingSince: 0,
		});
		const { day } = game.query("season.overview", {});
		const facts = game.send("season.playDay", { day });
		expect(ended(facts)).toContainEqual([TOP, "leave", "withdrawn"]);
		// He still wants out, and asks who manages the club now (#1763).
		expect(requestsOfForge(game)).toEqual([
			expect.objectContaining({ player: TOP, status: "met" }),
		]);
		expect(asked(facts)).toEqual([]);
	});
});

it("gives the same facts and state after closing and opening the career", () => {
	const { game } = unhappy();
	const session = game.session();
	const play = () => {
		const facts = [...answer(game, TOP, "reject"), ...playDay(game)];
		return { facts, market: marketNow(game) };
	};
	const live = play();
	game.restore({
		...session,
		state: { ...reread(session.state), setup: noPackagedContent },
	});
	expect(play()).toEqual(live);
});

it("keeps one open request per player, whatever the user answers", async () => {
	const { game } = unhappy();
	const start = game.session();
	const step = fc.oneof(
		fc.constant("play" as const),
		fc.record({
			player: fc.constantFrom(TOP, SUB),
			answer: fc.constantFrom("accept", "reject"),
		}),
		fc.record({ renew: fc.constantFrom(TOP, SUB) }),
		fc.record({ list: fc.constantFrom(TOP, SUB), listed: fc.boolean() }),
	);
	await fc.assert(
		fc.property(fc.array(step, { maxLength: 8 }), (steps) => {
			game.restore(start);
			for (const move of steps) {
				if (move === "play") playDay(game);
				else if ("renew" in move)
					game.attempt("market.offer", { ...low, player: move.renew });
				else if ("list" in move)
					game.attempt("market.setListed", {
						player: move.list,
						listed: move.listed,
					});
				else game.attempt("market.answerRequest", move);
				const { requests, listed } = marketNow(game);
				const open = requests.filter(({ status }) => status === "open");
				expect(new Set(open.map(({ player }) => player)).size).toBe(
					open.length,
				);
				for (const id of listed) expect(teamOf(game, id)).toBe("forge");
				expect(reread(game.session().state).career?.market).toEqual(
					marketNow(game),
				);
			}
		}),
		{ numRuns: 15 },
	);
});

describe("who sat out the last split", () => {
	/** A series of `team` in `stage`, each game with its players. */
	const series = (stage: string, ...games: string[][]) => ({
		competition: "rift-league",
		stage,
		teams: ["forge", "shoal"],
		games: games.map((players) => ({
			lines: players.map((player) => ({ player })),
		})),
	});
	const { season } = marketOf(marketCareer());
	const benched = (day: number, ...played: ReturnType<typeof series>[]) =>
		benchedIn(
			{
				...season,
				formats: sackable(season.formats).formats,
				records: new Map(played.map((record, i) => [`${i}`, record])),
			} as never,
			"forge",
			day,
		)(SUB, "balanced");
	const OVER = 999;

	it("is who played in less than half of its series", () => {
		const partly = series("playoffs", [TOP], [SUB]);
		const without = series("playoffs", [TOP]);
		expect(benched(OVER, partly, without)).toBe(false);
		expect(benched(OVER, partly, without, without)).toBe(true);
		expect(benched(OVER)).toBe(false);
	});

	it("only counts the last split to end", () => {
		const spring = series("regular", [TOP]);
		const summer = series("playoffs", [SUB]);
		expect(benched(OVER, spring, spring, summer)).toBe(false);
		// Before the summer ends, the last one is the spring.
		expect(benched(35, spring, summer)).toBe(true);
	});
});

describe("personality at the November opening", () => {
	it("only cites the missed season when it tipped the decision", () => {
		const game = atTheEnd("ambitious");
		const { career, season } = marketOf(game);
		const records = new Map(
			[...season.records].filter(([, r]) => r.stage === "regular"),
		);
		change(game, {
			season: { ...career.season, season: { ...season, records } },
		});
		const closed = game.session();
		opening(game);
		const now = marketOf(game);
		const player = playerIn(now, TOP);
		if (!player) throw new Error("Missing top");
		const leaves = (value: number) =>
			outlook(
				{
					...now,
					career: withMarket(now.career, { treatment: { [TOP]: value } }),
				},
				player,
				0,
			)?.wantsOut;
		let edge = -250;
		while (edge < 250 && leaves(edge)) edge++;
		const askAt = (value: number) => {
			game.restore(closed);
			change(game, {
				market: { ...marketNow(game), treatment: { [TOP]: value } },
			});
			return opening(game).find(
				(f) => f.type === "player.requested" && f.player === TOP,
			);
		};
		expect(askAt(edge + 10)).toBeUndefined();
		const ordinary = askAt(edge - 1);
		expect(ordinary?.kind).toBe("leave");
		expect(ordinary).not.toHaveProperty("missedSeason");
		const tipped = askAt(edge + 9);
		expect(tipped?.kind).toBe("leave");
		expect(tipped).toHaveProperty("missedSeason", true);
		expect(marketFacts.schema.safeParse(tipped).success).toBe(true);
		const session = game.session();
		game.restore({ ...session, state: reread(session.state) });
		const saved = marketNow(game).requests.find((r) => r.player === TOP);
		expect(saved).toHaveProperty("missedSeason", true);
		expect(opinionsOf(game, TOP).request).toHaveProperty("missedSeason", true);
	});

	it("only the competitor asks after sitting out two of five series", () => {
		const asks = (personality: PlayerPersonality) => {
			const game = atTheEnd(personality);
			const { career, season } = marketOf(game);
			// Five series of his club, however far it got in its playoffs.
			const all = [...season.records];
			const own = all.find(([, { teams }]) => teams.includes("forge"))?.[1];
			if (!own) throw new Error("Missing a series of forge");
			const withSub = own.games.map((game) => ({
				...game,
				lines: game.lines.map((line) =>
					line.player === TOP ? { ...line, player: SUB } : line,
				),
			}));
			expect(withSub).not.toEqual(own.games);
			const records = new Map([
				...all.filter(([, { teams }]) => !teams.includes("forge")),
				...[0, 1, 2, 3, 4].map(
					(i) =>
						[
							`forge-${i}`,
							{
								...own,
								stage: i < 3 ? "regular" : "playoffs",
								games: i < 3 ? withSub : own.games,
							},
						] as const,
				),
			]);
			change(game, {
				season: { ...career.season, season: { ...season, records } },
			});
			return asked(opening(game));
		};
		expect(asks("balanced")).not.toContainEqual([SUB, "minutes"]);
		expect(asks("competitor")).toContainEqual([SUB, "minutes"]);
	});
});
