import { describe, expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import type { SeasonFinances } from "../finance/season-finances";
import { reviewAiBoards } from "./ai-boards";
import type { Career } from "./career";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { prospects } from "./market-people";
import { boardObjectives } from "./objectives";
import { offerClubs } from "./offers";
import { climb, prestigeTeams } from "./prestige";

// Plan 30, P1 to P5 (#2015): what the board asks, what the players see, the
// offers and the AI's managers read the club's place by its fans. The seeds
// the competition plays with never move.

type Game = ReturnType<typeof careerCore>;
const start = { team: "forge", content: "fictional", seed: 7 } as const;

function careerOf(game: Game) {
	const { career } = game.session().state;
	const season = career?.season.season;
	if (!career?.finances || !season) throw new Error("no career");
	return { career, season, finances: career.finances };
}
const change = (game: Game, patch: Partial<Career>) => {
	const session = game.session();
	const career = { ...careerOf(game).career, ...patch };
	game.restore({ ...session, state: { ...session.state, career } });
};

/** `finances` with every place of each league turned around, this year. */
function turned(season: RunningSeason, finances: SeasonFinances) {
	const seeds = [...season.graph.teams.values()].sort(
		(a, b) => a.rank - b.rank,
	);
	const parts = { result: 0, titles: 0, rivals: 0, squad: 0, balance: 0 };
	const clubs = new Map(finances.clubs);
	for (const league of season.graph.leagues) {
		const own = seeds.filter(({ competition }) => competition === league);
		const paid = own.map(
			({ id }) => finances.clubs.get(id)?.budget.income.parts.fans ?? 0,
		);
		own.forEach(({ id }, index) => {
			const club = clubs.get(id);
			if (!club) throw new Error(`no budget of ${id}`);
			const place = own.length - index;
			const { income } = club.budget;
			const fans = paid[place - 1] ?? 0;
			clubs.set(id, {
				...club,
				budget: {
					...club.budget,
					income: { ...income, parts: { ...income.parts, fans } },
					fans: { place, previousPlace: index + 1, parts },
				},
			});
		});
	}
	return { ...finances, clubs };
}

function created(teams?: number) {
	const game = careerCore(teams ? { fictional: forgeAt() } : {});
	const facts = game.send("career.create", start);
	return { game, facts };
}
const contentOf = (season: RunningSeason, finances: SeasonFinances | null) => ({
	competitions: season.formats,
	teams: prestigeTeams(season, finances),
});

describe("the place of a club by its fans (P1, P2)", () => {
	const places = (order: string, fans: Record<string, number>) =>
		climb(
			[...order].map((team, index) => ({
				team,
				fans: fans[team] ?? 0,
				seed: index,
			})),
		).join("");

	it("P1: a club that passes four gets there in two years, two at a time", () => {
		const fans = { a: 50, b: 40, c: 30, d: 20, e: 60 };
		const once = places("abcde", fans);
		expect(once).toBe("abecd");
		expect(places(once, fans)).toBe("eabcd");
	});

	it("P2: with the same fans the seed decides", () => {
		const row = (team: string, seed: number) => ({ team, seed, fans: 7 });
		expect(climb([row("b", 2), row("a", 1), row("c", 3)])).toEqual([
			"a",
			"b",
			"c",
		]);
	});
});

describe("the clubs by their prestige", () => {
	it("P3: the first year they are the seeds", () => {
		const { season, finances } = careerOf(created().game);
		const seeds = [...season.graph.teams.values()];
		expect(prestigeTeams(season, finances)).toEqual(seeds);
		expect(prestigeTeams(season, null)).toEqual(seeds);
	});

	it("P3: the places share out the world ranks its league already had", () => {
		const { season, finances } = careerOf(created().game);
		const moved = turned(season, finances);
		const seeds = [...season.graph.teams.values()];
		const teams = prestigeTeams(season, moved);
		expect(teams.map(({ id }) => id)).toEqual(seeds.map(({ id }) => id));
		const ranks = (of: typeof teams) =>
			of.map(({ rank }) => rank).sort((a, b) => a - b);
		for (const league of season.graph.leagues) {
			const isOwn = ({ competition }: { competition: string }) =>
				competition === league;
			expect(ranks(teams.filter(isOwn))).toEqual(ranks(seeds.filter(isOwn)));
		}
		for (const { id } of teams)
			expect(boardObjectives(contentOf(season, moved), id).leagueRank).toBe(
				moved.clubs.get(id)?.budget.fans?.place,
			);
	});

	it("P5: a season that closed keeps the places it started with", () => {
		const { season, finances } = careerOf(created().game);
		const moved = turned(season, finances);
		const last = { ...season, year: season.year - 1 };
		expect(prestigeTeams(last, moved)).toEqual([
			...season.graph.teams.values(),
		]);
	});
});

describe("who reads the place of a club (P3)", () => {
	/** A career whose places are turned around: the last is the first. */
	function around() {
		const { game } = created();
		const { season, finances } = careerOf(game);
		change(game, { finances: turned(season, finances) });
		const seeds = [...season.graph.teams.values()].sort(
			(a, b) => a.rank - b.rank,
		);
		const [top] = seeds.filter(({ id }) => id !== "forge");
		const bottom = seeds.filter(({ id }) => id !== "forge").at(-1);
		if (!top || !bottom) throw new Error("no clubs");
		return { game, top: top.id, bottom: bottom.id };
	}
	const offer = (team: string) => ({
		offerId: team,
		team,
		expires: 10,
		kind: "preseason" as const,
	});

	it("the players see a contender in the club that climbed", () => {
		const { game, top, bottom } = around();
		const { career, season } = careerOf(game);
		const state = { career, season, day: 0 };
		const nobody = { id: "nobody", team: null };
		expect(prospects(state, nobody, bottom).titleContender).toBe(true);
		expect(prospects(state, nobody, top).titleContender).toBe(false);
	});

	it("an offer shows it, and its board asks for it once taken", () => {
		const { game, bottom } = around();
		change(game, { offers: [offer(bottom)] });
		const { season, finances } = careerOf(game);
		const { leagueRank, objectives } = boardObjectives(
			contentOf(season, finances),
			bottom,
		);
		expect(leagueRank).toBe(1);
		expect(game.query("career.offers", {})).toEqual([
			expect.objectContaining({ team: bottom, leagueRank }),
		]);
		const facts = game.send("career.acceptOffer", { offerId: bottom });
		expect(
			facts.find(({ type }) => type === "career.objectivesSet"),
		).toMatchObject({ leagueRank, objectives });
	});

	it("the strongest vacant club that hires is the one that climbed", () => {
		const { game, top, bottom } = around();
		const { career } = careerOf(game);
		const vacant = new Set<string | null>([top, bottom]);
		change(game, {
			offers: [offer("gone")],
			managers: career.managers.map((manager) =>
				vacant.has(manager.team) ? { ...manager, team: null } : manager,
			),
		});
		const hired = game
			.send("career.declineOffer", { offerId: "gone" })
			.filter(({ type }) => type === "career.managerHired")
			.map(({ team }) => team);
		expect(hired).toEqual([bottom, top]);
	});
});

const played = new Map<
	string,
	{ session: ReturnType<Game["session"]>; facts: Fact[] }
>();
/** A career of four clubs at its first final stop. */
function finished() {
	const game = careerCore({ fictional: forgeAt(100, 0) });
	const known = played.get("first");
	if (known) game.restore(known.session);
	const facts = known?.facts ?? [
		...game.send("career.create", start),
		...playToTheEnd(game, "forge"),
	];
	played.set("first", { session: game.session(), facts });
	return { game, facts: [...facts] };
}

describe("the next preseason", { timeout: 60_000 }, () => {
	/** Forge won it all; with the places turned around, the last climbs. */
	function opened(around: boolean) {
		const { game, facts } = finished();
		const { season, finances } = careerOf(game);
		if (around) change(game, { finances: turned(season, finances) });
		const closed = careerOf(game);
		const next = game.send("career.nextSeason", {});
		return { game, facts: [...facts, ...next], next, closed };
	}
	const without = ({ position: _, ...fact }: Fact) => fact;

	it("P3: its boards ask for the new places, the user's and the AI's", () => {
		const { game, next } = opened(true);
		const { career, season, finances } = careerOf(game);
		const content = contentOf(season, finances);
		const own = boardObjectives(content, "forge");
		expect(own.leagueRank).toBe(
			finances.clubs.get("forge")?.budget.fans?.place,
		);
		expect(next.find(({ type }) => type === "career.objectivesSet")).toEqual(
			expect.objectContaining(own),
		);
		expect(career.objectives).toEqual(own.objectives);
		// The clubs by strength an offer is drawn among are the same places.
		const level = new Map(
			offerClubs(content.teams).map(({ id, level }) => [id, level]),
		);
		const byLevel = [...level].sort((a, b) => b[1] - a[1]).map(([id]) => id);
		expect(byLevel).toEqual(
			[...finances.clubs]
				.sort(
					(a, b) =>
						(a[1].budget.fans?.place ?? 0) - (b[1].budget.fans?.place ?? 0),
				)
				.map(([id]) => id),
		);
	});

	it("P5: the season that closed is judged by the places it had, also reopened", () => {
		const { game, facts, closed } = opened(true);
		const { career, finances } = careerOf(game);
		// What cut each budget: the misses of the objectives it closed with.
		const before = reviewAiBoards(closed.season, closed.career);
		for (const [team, { current }] of before) {
			const missed = current.objectives.filter(({ met }) => !met).length;
			const { parts } = finances.clubs.get(team)?.budget.transferBudget ?? {};
			expect((parts?.objectives ?? 0) < 0).toBe(missed > 0);
			expect(career.aiBoards.get(team)?.previous).toBeUndefined();
		}
		const live = [...career.aiBoards];
		expect([
			...(reread(game.session().state, facts).career?.aiBoards ?? []),
		]).toEqual(live);
	});

	it("P4: the draws, the tiebreaks and the calendar are the same with and without prestige", () => {
		const season = (around: boolean) => {
			const { game, next } = opened(around);
			const seeds = [...careerOf(game).season.graph.teams.values()];
			const facts = [...next, ...playToTheEnd(game, "forge")];
			return {
				seeds,
				places: contentOf(careerOf(game).season, careerOf(game).finances).teams,
				facts: facts
					.filter(
						({ type }) =>
							!/^(career|finance|market|contract|staff)\./.test(type),
					)
					.map(without),
			};
		};
		const [plain, prestige] = [season(false), season(true)];
		// Two clubs that changed places, or there would be nothing to see.
		expect(prestige.places).not.toEqual(plain.places);
		expect(prestige.seeds).toEqual(plain.seeds);
		expect(plain.facts.length).toBeGreaterThan(100);
		expect(prestige.facts).toEqual(plain.facts);
	});
});
