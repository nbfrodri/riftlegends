import {
	type CareerFinances,
	careerFacts,
	checkSavedCareer,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { pairKey } from "../competition/chemistry";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { type AiBoard, reviewAiBoards } from "./ai-boards";
import { keepFans } from "./ai-boards.fixtures";
import type { CareerState } from "./career";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { seasonInput, updateOffers } from "./offer-flow";
import { offerClubs, preseasonOffers, receivedFact } from "./offers";
import { maxOfferLevel, reputationOf, seasonRecord } from "./reputation";
import { reputationOfFacts, seasonRecords } from "./reputation-facts";
import { TRUST_MAX } from "./sacking";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

// #1429 (plan 14, P3): after the final stop, `career.nextSeason` opens the
// preseason of the next year. It creates that year's season with the career's
// real formats and teams, sets the board's objectives again and keeps the
// closed season's verdicts in the history the sacking reads (plan 14 §6).

const start = { team: "forge", content: "fictional", seed: 7 } as const;

type Variant = "fictional" | "winning" | "losing";
const contents = {
	fictional: forgeAt(),
	winning: forgeAt(100, 0),
	losing: forgeAt(0),
} as const;

/**
 * Each variant's first season is played once, and its session at the final
 * stop is shared: a session is a value, so every test goes on from its own
 * copy, and none plays more than one season. `first` is the first season's
 * `season.created`.
 */
const finished = new Map<
	Variant,
	{
		readonly session: ReturnType<ReturnType<typeof careerCore>["session"]>;
		readonly first: Fact | undefined;
		/** Every fact of the career so far. */
		readonly facts: readonly Fact[];
	}
>();

/** A career that has played its first season to the final stop. */
function finishedCareer(variant: Variant = "fictional") {
	const game = careerCore({ fictional: contents[variant] });
	const done = finished.get(variant);
	if (done) {
		game.restore(done.session);
		return { game, first: done.first, facts: done.facts };
	}
	const facts = game.send("career.create", start);
	const first = facts.find(({ type }) => type === "season.created");
	facts.push(...playToTheEnd(game, "forge"));
	finished.set(variant, { session: game.session(), first, facts });
	return { game, first, facts };
}

const career = (game: ReturnType<typeof careerCore>) => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

describe("career.nextSeason after the final stop", () => {
	it("opens the new season with the offseason signing in the user's squad", () => {
		const { game } = finishedCareer();
		game.move({
			type: "market.transferred",
			player: "shoal-top",
			from: "shoal",
			to: "forge",
		});
		const session = game.session();
		const contracts = career(game).contracts.map((contract) =>
			"player" in contract && contract.player === "shoal-top"
				? { ...contract, untilSeason: 2027 }
				: contract,
		);
		game.restore({
			...session,
			state: { ...session.state, career: { ...career(game), contracts } },
		});
		game.send("career.nextSeason", {});
		expect(
			game.query("team.profile", { team: "forge" }).players,
		).toContainEqual(expect.objectContaining({ id: "shoal-top" }));
	});

	it("keeps the contracts in force, and extends the user's only players (R5)", () => {
		const { game } = finishedCareer();
		const session = game.session();
		const [first, ...rest] = career(game).contracts;
		if (!first) throw new Error("no contracts");
		const longer = { ...first, untilSeason: 2028 };
		const contracts = [longer, ...rest];
		game.restore({
			...session,
			state: { ...session.state, career: { ...career(game), contracts } },
		});
		const wages = () =>
			(game.query("career.finances", {}) as unknown as CareerFinances).wages;
		const before = wages().value;
		game.send("career.nextSeason", {});
		expect(career(game).contracts[0]).toEqual(longer);
		const kept = career(game).contracts;
		expect(kept).toHaveLength(contracts.length);
		for (const contract of kept.slice(1))
			if ("player" in contract)
				expect(contract.untilSeason).toBeGreaterThanOrEqual(2027);
		const mine = "player" in first && first.player.startsWith("forge-");
		expect(mine).toBe(true);
		expect(wages().value).toBeGreaterThanOrEqual(before);
		const { state } = game.session();
		expect(reread(state).career?.contracts).toEqual(kept);
	});

	it("creates the next year's season with the same formats and teams, and a seed of its own", () => {
		const { game, first } = finishedCareer();
		const facts = game.send("career.nextSeason", {});
		const [created] = facts;
		expect(created).toMatchObject({
			type: "season.created",
			year: 2027,
			seed: deriveSeed(7, SCOPES.season, 2027),
			humanTeam: "forge",
		});
		expect(created?.competitions).toEqual(first?.competitions);
		expect(created?.teams).toEqual(first?.teams);
		for (const fact of facts.filter(({ type }) => type.startsWith("career.")))
			expect(careerFacts.schema.safeParse(fact).success).toBe(true);
		// The board's objectives close the season's facts; the offers follow, and
		// then the players' contracts and what they ask for (plan 17, R1 and R5).
		const set = facts.findIndex(({ type }) => type === "career.objectivesSet");
		expect(
			facts.slice(0, set).filter(({ type }) => type.startsWith("career.")),
		).toMatchObject([{ type: "career.dayReached", day: -45 }]);
		const kinds = facts.slice(set + 1).map(({ type }) => type);
		expect(kinds.filter((type, i) => type !== kinds[i - 1])).toEqual([
			"career.offerReceived",
			"contract.renewed",
			"player.requested",
		]);
		expect(game.query("season.overview", {})).toMatchObject({ year: 2027 });
	});

	it("keeps the formats the career saved, not the ones of the build that opens it", () => {
		const { game } = finishedCareer();
		const session = game.session();
		const saved = session.state.career;
		const closed = saved?.season.season;
		if (!saved || !closed) throw new Error("no season");
		// A format the build does not ship: the career's own copy decides.
		const formats = closed.formats.map((format) => ({
			...format,
			tiebreakerBestOf: 5 as const,
		}));
		game.restore({
			...session,
			state: {
				...session.state,
				career: {
					...saved,
					season: { ...saved.season, season: { ...closed, formats } },
				},
			},
		});
		const [created] = game.send("career.nextSeason", {});
		expect(created?.competitions).toEqual(formats);
	});

	it("refuses, without throwing, a closed season whose saved formats are not formats", () => {
		const { game } = finishedCareer();
		const session = game.session();
		const saved = session.state.career;
		const closed = saved?.season.season;
		if (!saved || !closed) throw new Error("no season");
		game.restore({
			...session,
			state: {
				...session.state,
				career: {
					...saved,
					season: { ...saved.season, season: { ...closed, formats: [] } },
				},
			},
		});
		expect(game.attempt("career.nextSeason", {})).toMatchObject({
			ok: false,
			error: { code: "career-damaged" },
		});
	});

	it("opens a preseason: no day played, the objectives pending and no series in play", () => {
		const { game } = finishedCareer();
		game.send("career.nextSeason", {});
		const overview = game.query("career.overview", {}) as {
			year: number;
			day: number | null;
			objectives: { status: string }[];
			recent: unknown[];
		};
		expect(overview.year).toBe(2027);
		expect(overview.day).not.toBeNull();
		expect(overview.objectives.length).toBeGreaterThan(0);
		expect(
			overview.objectives.every(({ status }) => status === "pending"),
		).toBe(true);
		expect(overview.recent).toEqual([]);
		expect(career(game).verdicts).toEqual([]);
		expect(game.season()?.human).toBeUndefined();
		expect(game.season()?.season?.records.size).toBe(0);
		expect(game.query("season.seriesInPlay", {})).toBeNull();
		expect(game.query("career.overview", {})).not.toHaveProperty("sacked");
	});

	it("keeps the closed season's verdicts in the history, protected as the career's first (D10)", () => {
		const { game } = finishedCareer();
		const verdicts = career(game).verdicts;
		game.send("career.nextSeason", {});
		expect(career(game).history).toEqual([
			{
				season: 2026,
				objectives: verdicts.map(({ objective, met }) => ({
					id: objective,
					met,
				})),
				protected: true,
			},
		]);
	});

	it("is refused once the next season has started, and works again at its end", () => {
		// A Forge that meets its objectives: the board never sacks it.
		const { game } = finishedCareer("winning");
		game.send("career.nextSeason", {});
		expect(game.attempt("career.nextSeason", {})).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		playToTheEnd(game, "forge");
		const [created] = game.send("career.nextSeason", {});
		expect(created).toMatchObject({
			year: 2028,
			seed: deriveSeed(deriveSeed(7, SCOPES.season, 2027), SCOPES.season, 2028),
		});
		const history = career(game).history;
		expect(history.map(({ season }) => season)).toEqual([2026, 2027]);
		// The board could sack in 2027: only the first season is protected.
		expect(history[1]?.protected).toBeUndefined();
	});
});

describe("vacancy offers after the user's league finishes", () => {
	it("uses the same ceiling as the facts before nextSeason", () => {
		const { game, facts } = finishedCareer("losing");
		const club = career(game);
		const season = club.season.season;
		if (!season) throw new Error("no season");
		const clubs = offerClubs([...season.graph.teams.values()]).filter(
			({ id }) => id !== club.team,
		);
		const ceiling = maxOfferLevel(reputationOfFacts(facts).value);
		const expected = clubs
			.filter(({ level }) => level <= ceiling)
			.map(({ id }) => id);
		const { offers } = updateOffers(
			club,
			club.season,
			clubs.map(({ id }) => id),
		);
		expect(offers.map(({ team }) => team)).toEqual(expected);
		expect(club.records).toEqual([]);
	});

	it("includes the current league exactly once, even when already recorded", () => {
		const { game, facts } = finishedCareer("winning");
		const season = game.season()?.season;
		if (!season) throw new Error("no season");
		const input = seasonInput(season);
		for (const records of [[], seasonRecords(facts)])
			expect(reputationOf(records, input, start.team)).toEqual(
				reputationOfFacts(facts),
			);
	});
});

describe("the preseason's offers (plan 14 §6, O7; #1101)", () => {
	it("keeps the closed season as the reputation reads it from the facts", () => {
		const { game, facts } = finishedCareer();
		game.send("career.nextSeason", {});
		expect(career(game).records).toEqual(seasonRecords(facts));
	});

	it("keeps each AI manager's closed season as the reputation reads it (plan 52, G4)", () => {
		const { game } = finishedCareer();
		const before = career(game).managers;
		const season = career(game).season.season;
		if (!season) throw new Error("no season");
		const closed = seasonInput(season);
		game.send("career.nextSeason", {});
		const managers = career(game).managers;
		expect(managers.map(({ id, team }) => ({ id, team }))).toEqual(
			before.map(({ id, team }) => ({ id, team })),
		);
		for (const manager of managers) {
			const record = seasonRecord(closed, manager.team ?? "");
			expect(record).not.toBeNull();
			expect(manager.records).toEqual([record]);
		}
	});

	it("draws the offers of the stream with the reputation of the facts", () => {
		// Every variant draws with its own reputation; one has offers at least.
		const drawn = (["fictional", "winning", "losing"] as const).map(
			(variant) => {
				const { game, facts } = finishedCareer(variant);
				const next = game.send("career.nextSeason", {});
				const [created] = next;
				const teams = created?.teams as {
					id: string;
					region: string;
					rank: number;
				}[];
				const expected = preseasonOffers({
					seed: created?.seed as number,
					season: 2027,
					day: 0,
					enabled: true,
					reputation: reputationOfFacts([...facts, ...next]).value,
					waitedDays: 0,
					clubs: offerClubs(teams),
					current: "forge",
					previous: null,
					region: teams.find(({ id }) => id === "forge")?.region ?? null,
					promotion: false,
					open: [],
				});
				const received = next.filter(
					({ type }) => type === "career.offerReceived",
				);
				expect(received).toEqual(
					expected.map((offer) => expect.objectContaining(receivedFact(offer))),
				);
				expect(career(game).offers).toEqual(
					expected.map(({ offerId, team, expires, kind }) => ({
						offerId,
						team,
						expires,
						kind,
					})),
				);
				return expected.length;
			},
		);
		expect(drawn.some((count) => count > 0)).toBe(true);
	});

	/** The clubs that offer, as drawn, after a season of `seed` that was `bad` for Shoal. */
	function offering(seed: number, bad: boolean) {
		const { game } = finishedCareer("winning");
		const session = game.session();
		const ended = career(game);
		const { season } = ended.season;
		const record = season && seasonRecord(seasonInput(season), "forge");
		if (!season || !record) throw new Error("no season");
		const objectives = [true, !bad, !bad].map((met, n) => ({
			id: `o${n}`,
			met,
		}));
		const board: AiBoard = {
			previous: undefined,
			current: { season: season.year, objectives },
			trust: TRUST_MAX,
			reason: null,
		};
		const next = {
			...ended,
			season: { ...ended.season, season: { ...season, seed } },
			// Two more seasons as the first: a reputation that all the clubs fit.
			records: [1, 2].map((ago) => ({ ...record, season: season.year - ago })),
			aiBoards: new Map(ended.aiBoards).set("shoal", board),
			managers: ended.managers.map((manager) => ({
				...manager,
				since: season.year - 1,
			})),
		};
		game.restore({ ...session, state: { ...session.state, career: next } });
		game.send("career.nextSeason", {});
		expect(career(game).aiBoards.get("shoal")?.previous).toEqual(board.current);
		return career(game)
			.offers.map(({ team }) => team)
			.join();
	}

	it("gives a club in danger its double weight in the draw (plan 52, M6)", () => {
		const seeds = Array.from({ length: 12 }, (_, seed) => seed + 1);
		const first = (bad: boolean) =>
			seeds.filter((seed) => offering(seed, bad).startsWith("shoal")).length;
		expect(first(true)).toBeGreaterThan(first(false));
	});

	it("offers and hires the same whatever the order of the teams (plan 52, D1)", () => {
		const { game } = finishedCareer("winning");
		const session = game.session();
		const club = career(game);
		const { season } = club.season;
		if (!season) throw new Error("no season");
		const saved = [...season.graph.teams];
		// Two vacant clubs, so the draw decides which can hire.
		const managers = club.managers.map((manager, n) =>
			n < 2 ? { ...manager, team: null } : manager,
		);
		// The best reputation, so every club can draw an offer.
		const best = { level: 10000, placement: 1, teams: 10, titles: [10000] };
		const records = [2024, 2025].map((season) => ({ season, ...best }));
		const opened = (seed: number, teams: typeof saved) => {
			const graph = { ...season.graph, teams: new Map(teams) };
			const closed = { ...season, seed, graph };
			game.restore({
				...session,
				state: {
					...session.state,
					career: {
						...club,
						managers,
						records,
						season: { ...club.season, season: closed },
					},
				},
			});
			return game
				.send("career.nextSeason", {})
				.filter(({ type }) => /^career\.(offer|manager)/.test(type))
				.map(({ position: _, ...fact }) => fact);
		};
		const seeds = Array.from({ length: 10 }, (_, seed) => seed);
		const inOrder = seeds.map((seed) => opened(seed, saved));
		expect(inOrder.flat().length).toBeGreaterThan(0);
		expect(seeds.map((seed) => opened(seed, [...saved].reverse()))).toEqual(
			inOrder,
		);
	});

	it("hires before it retires the managers of a third preseason (plan 52, H4)", () => {
		const { game } = finishedCareer("winning");
		const session = game.session();
		const club = career(game);
		const [first] = club.managers;
		if (!first) throw new Error("no manager");
		// Without a club since 2024: 2025, 2026 and now 2027. With no offers
		// (D2), the vacant club hires at once.
		const idle = (n: number, placement: number) => ({
			...first,
			id: `manager-${n}`,
			nick: `idle${n}`,
			team: null,
			since: 2020,
			records: [
				{ season: 2023, level: 10000, placement, teams: 10, titles: [] },
			],
		});
		const managers = [...club.managers.slice(1), idle(40, 1), idle(41, 2)];
		game.restore({
			...session,
			state: {
				...session.state,
				career: { ...club, managers, sacking: false },
			},
		});
		const facts = game.send("career.nextSeason", {});
		expect(
			facts
				.filter(({ type }) => type.startsWith("career.manager"))
				.map(({ type, manager, team }) => ({ type, manager, team })),
		).toEqual([
			{ type: "career.managerHired", manager: "manager-40", team: first.team },
			{ type: "career.managerLeft", manager: "manager-41", team: undefined },
		]);
		const left = career(game).managers.map(({ id }) => id);
		expect(left).toContain("manager-40");
		expect(left).not.toContain("manager-41");
	});

	it("draws none with the sacking option off (D2)", () => {
		const game = careerCore({ fictional: contents.fictional });
		game.send("career.create", { ...start, sacking: false });
		playToTheEnd(game, "forge");
		const next = game.send("career.nextSeason", {});
		expect(next.some(({ type }) => type.startsWith("career.offer"))).toBe(
			false,
		);
	});

	it("lapses the closed season's offers that are still open", () => {
		const { game } = finishedCareer();
		const session = game.session();
		const saved = career(game);
		const old = {
			offerId: "old",
			team: "shoal",
			expires: 999,
			kind: "vacancy",
		} as const;
		game.restore({
			...session,
			state: { ...session.state, career: { ...saved, offers: [old] } },
		});
		const next = game.send("career.nextSeason", {});
		expect(
			next.filter(({ type }) => type === "career.offerExpired"),
		).toMatchObject([{ offerId: "old" }]);
		expect(career(game).offers.some(({ offerId }) => offerId === "old")).toBe(
			false,
		);
	});
});

describe("five losing years with sacking off (plan 52, D3)", () => {
	interface Year {
		readonly session: ReturnType<ReturnType<typeof careerCore>["session"]>;
		readonly forge: AiBoard | undefined;
		readonly facts: readonly Fact[];
	}
	const years: Year[] = [];

	/** The career after `count` years: each is played once and goes on from the last. */
	function afterYears(count: number) {
		const game = careerCore({ fictional: contents.losing });
		const last = years.at(-1);
		if (last) game.restore(last.session);
		else {
			game.send("career.create", { ...start, team: "shoal", sacking: false });
		}
		while (years.length < count) {
			const facts = playToTheEnd(game, "shoal");
			const forge = career(game).aiBoards.get("forge");
			facts.push(...game.send("career.nextSeason", {}));
			years.push({ session: game.session(), forge, facts });
		}
		return years[count - 1] as Year;
	}

	it.each([1, 2, 3, 4, 5])(
		"keeps every manager and makes no offers in year %i",
		(count) => {
			const { session, forge, facts } = afterYears(count);
			// The places the year opened with: none moved in the first one.
			const opened = years[count - 2]?.session.state.career?.finances;
			const { place = 1 } = opened?.clubs.get("forge")?.budget.fans ?? {};
			// Once its fans leave, its board stops asking for the final: all four
			// clubs do enough (P3). The dice say after which year.
			const asksLess = place > 1;
			expect(forge?.current).toMatchObject({
				season: 2025 + count,
				objectives: [{ met: asksLess }],
			});
			// Two misses in a row, which would sack, and in the end fewer fans.
			if (count <= 2) expect(asksLess).toBe(false);
			if (count === 5) expect(asksLess).toBe(true);
			expect(
				facts.filter(({ type }) =>
					/^career\.(sacked|managerLeft|vacancyOpened|offer)/.test(type),
				),
			).toEqual([]);
			// The clubs of the managers when the career was created.
			expect(session.state.career?.managers.map(({ team }) => team)).toEqual([
				"breakwater",
				"forge",
				"sunspoke",
			]);
		},
	);
});

describe("the board at each split (plan 14 §6, plan 52)", () => {
	it("reviews a split for the AI even without a user verdict", () => {
		const game = careerCore({ fictional: contents.losing });
		game.send("career.create", { ...start, team: "shoal" });
		const session = game.session();
		const club = career(game);
		const season = club.season.season;
		if (!season) throw new Error("no season");
		// Treat regular play and playoffs as separate splits. The user joined
		// with no objectives left. Only the AI has a verdict to check.
		const formats = structuredClone(season.formats);
		for (const league of formats)
			for (const stage of league.stages)
				stage.name = {
					split: stage.id === "regular" ? "spring" : "summer",
					stage: stage.id,
				};
		game.restore({
			...session,
			state: {
				...session.state,
				career: {
					...club,
					season: { ...club.season, season: { ...season, formats } },
					objectives: [],
				},
			},
		});
		const facts: Fact[] = [];
		while (!facts.some(({ type }) => type === "competition.stageFinished")) {
			const pending = game.season()?.season?.pending;
			const { day } = game.query("season.overview", {});
			facts.push(
				...(pending
					? game.send("season.simulateSeries", { series: pending })
					: game.send("season.playDay", { day })),
			);
		}
		expect(facts.some(({ type }) => type === "career.objectiveResolved")).toBe(
			false,
		);
		const board = career(game).aiBoards.get("forge");
		expect(board?.current.objectives).toEqual([
			{ id: "rift-league/spring", met: false },
		]);
		expect(board?.trust).toBeGreaterThan(0);
		expect(board?.reason).toBeNull();
	});

	it("checks every AI club without user facts and recovers its previous verdicts on load", () => {
		const game = careerCore({ fictional: contents.losing });
		game.send("career.create", { ...start, team: "shoal" });
		const managers = career(game).managers;
		const forge = managers.find(({ team }) => team === "forge");
		for (const year of [2026, 2027, 2028]) {
			const before = career(game);
			const facts = playToTheEnd(game, "shoal");
			const boards = career(game).aiBoards;
			expect([...boards.keys()].sort()).toEqual(
				managers.map(({ team }) => team).sort(),
			);
			const verdicts = reviewAiBoards(
				game.season()?.season,
				before,
				before.aiBoards,
			);
			expect(verdicts.get("forge")).toMatchObject({
				current: {
					season: year,
					objectives: [{ id: "rift-league", met: false }],
				},
				reason: year === 2028 ? "repeated" : null,
			});
			expect(boards.get("forge")?.current).toEqual(
				verdicts.get("forge")?.current,
			);
			expect(boards.get("forge")?.reason).toBeNull();
			expect(
				facts.filter(({ type }) => type === "career.objectiveResolved"),
			).toHaveLength(1);
			expect(facts.some(({ type }) => type === "career.sacked")).toBe(false);
			const departures = facts.filter(
				({ type, team }) =>
					team === "forge" &&
					(type === "career.managerLeft" || type === "career.vacancyOpened"),
			);
			expect(departures).toMatchObject(
				year === 2028
					? [
							{
								type: "career.managerLeft",
								manager: forge?.id,
								reason: "sacked",
							},
							{ type: "career.vacancyOpened" },
						]
					: [],
			);
			expect(
				career(game).managers.find(({ id }) => id === forge?.id)?.team,
			).toBe(year === 2028 ? null : "forge");
			if (year === 2028) {
				for (const change of [
					{ sacking: false },
					{
						managers: before.managers.map((manager) => ({
							...manager,
							since: year,
						})),
					},
				]) {
					const review = reviewAiBoards(
						game.season()?.season,
						{ ...before, ...change },
						verdicts,
					).get("forge");
					expect(review?.current).toEqual(boards.get("forge")?.current);
					expect(review?.reason).toBeNull();
				}
				break;
			}
			game.send("career.nextSeason", {});
			const { state } = game.session();
			const checked = checkSavedCareer(
				parseCareer({ content: careerContent(state), ...saveCareer(state) }),
			);
			if (!checked) throw new Error("invalid career");
			const back = readCareer(state.setup, checked, facts);
			expect(back.career?.aiBoards).toEqual(career(game).aiBoards);
			game.restore({ ...game.session(), state: back });
		}
	});

	it("forgives the first season, then sacks for two consecutive failed seasons", () => {
		const { game } = finishedCareer("losing");
		expect(career(game).sacked).toBeNull();
		game.send("career.nextSeason", {});
		expect(
			playToTheEnd(game, "forge").some(({ type }) => type === "career.sacked"),
		).toBe(false);
		keepFans(game, "forge");
		game.send("career.nextSeason", {});
		const facts: Fact[] = playToTheEnd(game, "forge");
		expect(facts.filter(({ type }) => type === "career.sacked")).toMatchObject([
			{ season: 2028, reason: "repeated" },
		]);
		expect(game.query("career.overview", {}).sacked).toEqual({
			season: 2028,
			reason: "repeated",
		});
		// The user waits for an offer until the next season starts (W1).
		expect(facts).toContainEqual(
			expect.objectContaining({ type: "career.waitingStarted", until: 2029 }),
		);
	});
});

/** Saves `state` with `previous` as the last save and reads it back. */
function reopen(state: CareerState, previous: CareerState) {
	const saved = saveCareer(state, previous);
	const checked = checkSavedCareer(
		parseCareer({ content: careerContent(state), ...saved }),
	);
	if (!checked) throw new Error("not a career this build writes");
	return { saved, back: readCareer({ ...state.setup }, checked) };
}

describe("saving the career that opens the next season", () => {
	it("says which season it closed, so its series rows move under its year", () => {
		const { game } = finishedCareer();
		const previous = game.session().state;
		game.send("career.nextSeason", {});
		const { state } = game.session();
		const { saved, back } = reopen(state, previous);
		expect(saved.closedSeason).toBe(2026);
		expect(saved.series).toEqual([]);
		expect(saveCareer(back).state).toBe(saveCareer(state).state);
		// A save within a season closes nothing.
		expect(saveCareer(state, state).closedSeason).toBeUndefined();
		expect(saveCareer(previous).closedSeason).toBeUndefined();
	});
});

it("keeps the chemistry earned in a closed season when the next one reopens", () => {
	const { game } = finishedCareer();
	const pairs = () => game.season()?.season?.content.pairs;
	const key = pairKey("forge-top", "forge-jungle");
	const earned = pairs();
	expect(earned?.get(key)).toBeGreaterThan(7_000);
	game.send("career.nextSeason", {});
	expect(pairs()).toEqual(earned);
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
	expect(pairs()).toEqual(earned);
	// A file with chemistry no pair can have is damaged (#966).
	const readable = (value: number) => {
		const { state, series } = saveCareer(session.state);
		const edited = state.replace(
			`[${JSON.stringify(key)},${earned?.get(key)}]`,
			`[${JSON.stringify(key)},${value}]`,
		);
		expect(edited).not.toBe(state);
		const content = careerContent(session.state);
		return !!checkSavedCareer(parseCareer({ content, state: edited, series }));
	};
	expect([10_000, 10_001, -1].map(readable)).toEqual([true, false, false]);
});
