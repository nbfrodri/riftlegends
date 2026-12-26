import { describe, expect, it, vi } from "vitest";
import { reviewAiBoards } from "./ai-boards";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { settleContracts } from "./contract-end";
import { prospects } from "./market-people";
import { boardObjectives } from "./objectives";
import { offerClubs } from "./offers";
import { climb, prestigeContent, prestigeTeams } from "./prestige";
import { careerOf, change, type Game, turned } from "./prestige.fixtures";

// Plan 30, P1 to P3 and P5 (#2015): what the board asks, what the players see, the
// offers and the AI's managers read the club's place by its fans. The seeds
// the competition plays with never move: `prestige-real.test.ts` (P4).

// What the preseason gives it: nothing it settles today shows the places.
vi.mock("./contract-end", async (original) => {
	const module = await original<typeof import("./contract-end")>();
	return { ...module, settleContracts: vi.fn(module.settleContracts) };
});

const start = { team: "forge", content: "fictional", seed: 7 } as const;

function created(teams?: number) {
	const game = careerCore(teams ? { fictional: forgeAt() } : {});
	const facts = game.send("career.create", start);
	return { game, facts };
}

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
			expect(
				boardObjectives(prestigeContent(season, moved), id).leagueRank,
			).toBe(moved.clubs.get(id)?.budget.fans?.place);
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
			prestigeContent(season, finances),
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
	it("P3: its boards ask for the new places, the user's and the AI's", () => {
		const { game } = finished();
		const closed = careerOf(game);
		change(game, { finances: turned(closed.season, closed.finances) });
		const next = game.send("career.nextSeason", {});
		const { career, season, finances } = careerOf(game);
		const content = prestigeContent(season, finances);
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

	it("P3: the contracts that end are settled with the new places", () => {
		const { game } = finished();
		const closed = careerOf(game);
		change(game, { finances: turned(closed.season, closed.finances) });
		vi.mocked(settleContracts).mockClear();
		game.send("career.nextSeason", {});
		const { season, finances } = careerOf(game);
		const [state] = vi.mocked(settleContracts).mock.calls[0] ?? [];
		if (!state) throw new Error("no contracts settled");
		const places = prestigeTeams(state.season, state.career.finances);
		expect(places).toEqual(prestigeTeams(season, finances));
		expect(places).not.toEqual([...season.graph.teams.values()]);
	});

	it("P5: the season that closed is judged by the places it had, also reopened", () => {
		const { game, facts } = finished();
		const { career, season, finances } = careerOf(game);
		// Managers of earlier seasons: the one that closes counts for them.
		change(game, {
			finances: turned(season, finances),
			managers: career.managers.map((row) => ({ ...row, since: 2020 })),
		});
		const { career: turnedCareer } = careerOf(game);
		const judged = reviewAiBoards(season, turnedCareer);
		expect(judged).not.toEqual(
			reviewAiBoards(season, { ...turnedCareer, finances }),
		);
		change(game, { aiBoards: judged });
		facts.push(...game.send("career.nextSeason", {}));
		const { career: next, finances: money } = careerOf(game);
		for (const [team, { current }] of judged) {
			expect(next.aiBoards.get(team)?.previous).toEqual(current);
			// What cut its budget are the same misses.
			const { parts } = money.clubs.get(team)?.budget.transferBudget ?? {};
			expect((parts?.objectives ?? 0) < 0).toBe(
				current.objectives.some(({ met }) => !met),
			);
		}
		const read = reread(game.session().state, facts).career?.aiBoards;
		expect([...(read ?? [])]).toEqual([...next.aiBoards]);
	});
});
