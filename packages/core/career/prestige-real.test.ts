import { describe, expect, it } from "vitest";
import type { RunningSeason } from "../competition/handlers";
import { quickDay } from "../competition/quick-season.fixtures";
import { stageKey } from "../competition/stage-model";
import { leagueFinances } from "../content/league-finances";
import { max } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { lazy } from "../test/lazy";
import { careerCore } from "./career.fixtures";
import { movedFans } from "./club-fans";
import { prestigeTeams } from "./prestige";
import { careerOf, change, turned } from "./prestige.fixtures";

// Plan 30, P4 (#2015): prestige never moves the seeds of the competition. The
// second year of a real career, whose series get a made-up result, is played
// twice: as its boards see the clubs and with every place turned around.

function playOut(from: RunningSeason) {
	let season = from;
	const facts: Emitted[] = [];
	for (let next = quickDay(season); next; next = quickDay(season)) {
		season = next.season;
		facts.push(...next.facts);
	}
	return { season, facts };
}

/** A real career at its first final stop. */
const finished = lazy(() => {
	const game = careerCore();
	game.send("career.create", { team: "T1", seed: 7 });
	const { career, season } = careerOf(game);
	const closed = playOut(season).season;
	change(game, { season: { ...career.season, season: closed } });
	return game.session();
});

function secondYear(around: boolean) {
	const game = careerCore();
	game.restore(finished());
	const { season: closed, finances: before } = careerOf(game);
	if (around) change(game, { finances: turned(closed, before) });
	const next = game.send("career.nextSeason", {});
	const { season, finances } = careerOf(game);
	const played = playOut(season);
	return {
		closed,
		before,
		finances,
		opened: next.filter(({ type }) => /^(season|competition)\./.test(type)),
		seeds: [...season.graph.teams.values()],
		places: prestigeTeams(season, finances),
		calendar: [season.calendar, played.season.calendar],
		facts: played.facts,
	};
}
const plain = lazy(() => secondYear(false));
const around = lazy(() => secondYear(true));

describe("the second year of a real career", { timeout: 60_000 }, () => {
	it("P4: the draws, the tiebreaks and the calendar are the same with and without prestige", () => {
		// The clubs changed places, or there would be nothing to see.
		expect(around().places).not.toEqual(plain().places);
		expect(plain().seeds).toEqual([...plain().closed.graph.teams.values()]);
		expect(around().seeds).toEqual(plain().seeds);
		expect(around().opened).toEqual(plain().opened);
		expect(around().calendar).toEqual(plain().calendar);
		expect(around().facts).toEqual(plain().facts);
		const types = new Set(plain().facts.map(({ type }) => type));
		expect(types).toContain("competition.drawn");
		expect(types).toContain("competition.qualified");
		expect(
			plain().facts.some(
				(fact) => fact.type === "competition.seriesRecorded" && fact.tiebreaker,
			),
		).toBe(true);
	});

	it("A2: the fans of each real league add up to what they did", () => {
		const { closed, before, finances } = plain();
		const teams = [...closed.graph.teams.values()];
		for (const league of closed.graph.leagues) {
			const total = ({ clubs }: typeof before) =>
				teams
					.filter(({ competition }) => competition === league)
					.map(({ id }) => clubs.get(id)?.budget.income.parts.fans ?? 0)
					.reduce((sum, fans) => sum + fans, 0);
			expect(total(before)).toBeGreaterThan(0);
			expect([league, total(finances)]).toEqual([league, total(before)]);
		}
		expect(finances.clubs).not.toEqual(before.clubs);
	});

	it("A9: the champion is who wins the league's last final, not another split's (#2059)", () => {
		const { closed, before } = plain();
		/** How the fans of `team` move, had it 140 % of what the first opens with. */
		const moveOf = (team: string, league: string) => {
			const club = before.clubs.get(team);
			if (!club) throw new Error(`no budget of ${team}`);
			const { income } = club.budget;
			const fans = ((leagueFinances(league).bySeed[0]?.fans ?? 0) * 14) / 10;
			const parts = { ...income.parts, fans };
			const budget = { ...club.budget, income: { ...income, parts } };
			const clubs = new Map(before.clubs).set(team, { ...club, budget });
			const moved = movedFans(closed, { ...before, clubs }).get(team);
			return (moved?.amount ?? Number.NaN) - fans;
		};
		const others: number[] = [];
		for (const { id: league, stages } of closed.formats) {
			if (!closed.graph.leagues.has(league)) continue;
			const winners = stages
				.filter(({ id }) => /playoffs$|finals$/.test(id))
				.map(
					({ id: stage }) =>
						closed.stages
							.get(stageKey({ competition: league, stage }))
							?.standings.rows.find(({ rank }) => rank === 1)?.team ?? "",
				);
			const champion = winners.pop() ?? "";
			expect(moveOf(champion, league)).toBeGreaterThanOrEqual(0);
			for (const team of winners)
				if (team !== champion) others.push(moveOf(team, league));
		}
		expect(others.length).toBeGreaterThan(0);
		expect(others.reduce(max)).toBeLessThan(0);
	});
});
