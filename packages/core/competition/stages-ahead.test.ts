import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import type { RunningSeason } from "./handlers";
import { eventYear, leagueYear } from "./quick-season.fixtures";
import { projectSchedule } from "./season-views";
import { type StageRef, stageKey } from "./stage-model";
import { stagesAhead } from "./stages-ahead";

// Where a team still has to play as far as the results tell (#2241), over the
// real year of each competition alone, with made-up results.

const LEAGUES = ["LCK", "LPL", "LEC", "LCS", "LCP", "CBLOL"] as const;
const EVENTS = ["first-stand", "msi", "worlds"] as const;
const yearOf = new Map<string, () => RunningSeason[]>([
	...LEAGUES.map((id) => [id, lazy(() => leagueYear(id))] as const),
	...EVENTS.map((id) => [id, lazy(() => eventYear(id))] as const),
]);
const daysOf = (id: string) => yearOf.get(id)?.() ?? [];

const keys = (season: RunningSeason, team: string) =>
	stagesAhead(season, team).map(stageKey);

/** The season of `competition` on the first day `when` holds. */
function seasonWhen(
	competition: string,
	when: (season: RunningSeason) => boolean,
) {
	const found = daysOf(competition).find(when);
	if (!found) throw new Error("the year never gets there");
	return found;
}

const ref = (competition: string, stage: string): StageRef => ({
	competition,
	stage,
});
const LEC_PLAYOFFS = stageKey(ref("LEC", "versus-playoffs"));
const SWISS = stageKey(ref("worlds", "swiss"));
const KNOCKOUT = stageKey(ref("worlds", "knockout"));

const bracketOf = (season: RunningSeason, key: string) =>
	season.stages.get(key)?.bracket?.matches ?? [];

describe("the stages a team still has to play in (#2241)", () => {
	it("leaves the playoffs to the teams that got there", () => {
		const season = seasonWhen(
			"LEC",
			(day) => day.stages.has(LEC_PLAYOFFS) && !day.outcomes.has(LEC_PLAYOFFS),
		);
		const entrants = new Set(
			bracketOf(season, LEC_PLAYOFFS).flatMap(({ teamA, teamB }) => [
				teamA,
				teamB,
			]),
		);
		const rows = season.stages.get(stageKey(ref("LEC", "versus")))?.standings
			.rows;
		expect(rows).toHaveLength(10);
		for (const { team } of rows ?? [])
			expect(keys(season, team).includes(LEC_PLAYOFFS), team).toBe(
				entrants.has(team),
			);
	});

	it("keeps a team that waits for its rival and leaves out a beaten one", () => {
		const season = seasonWhen("LEC", (day) =>
			bracketOf(day, LEC_PLAYOFFS).some(
				({ status, teamA, teamB }) =>
					status === "waiting" && (teamA === null) !== (teamB === null),
			),
		);
		const waiting = bracketOf(season, LEC_PLAYOFFS).find(
			({ status, teamA, teamB }) =>
				status === "waiting" && (teamA ?? teamB) !== null,
		);
		expect(keys(season, waiting?.teamA ?? waiting?.teamB ?? "")).toContain(
			LEC_PLAYOFFS,
		);
		const later = seasonWhen("LEC", (day) =>
			bracketOf(day, LEC_PLAYOFFS).some(
				({ side, status }) => side === "lower" && status === "done",
			),
		);
		const out = bracketOf(later, LEC_PLAYOFFS).find(
			({ side, status }) => side === "lower" && status === "done",
		);
		expect(keys(later, out?.loser ?? "")).not.toContain(LEC_PLAYOFFS);
	});

	it("drops a team knocked out of a Swiss still in play and keeps the one through", () => {
		const season = seasonWhen(
			"worlds",
			(day) =>
				!day.outcomes.has(SWISS) &&
				(day.stages.get(SWISS)?.standings.rows ?? []).some(
					({ seriesLosses }) => seriesLosses === 3,
				) &&
				(day.stages.get(SWISS)?.standings.rows ?? []).some(
					({ seriesWins }) => seriesWins === 3,
				),
		);
		const rows = season.stages.get(SWISS)?.standings.rows ?? [];
		const out = rows.find(({ seriesLosses }) => seriesLosses === 3);
		const through = rows.find(({ seriesWins }) => seriesWins === 3);
		expect(keys(season, out?.team ?? "")).toEqual([]);
		expect(keys(season, through?.team ?? "")).toEqual([SWISS]);
	});

	it("has nothing ahead for anyone once the year is over", () => {
		const season = daysOf("worlds").at(-1) as RunningSeason;
		const champion = season.stages.get(KNOCKOUT)?.bracket?.champion ?? "";
		expect(champion).not.toBe("");
		expect(stagesAhead(season, champion)).toEqual([]);
	});

	it.each([...LEAGUES, ...EVENTS])(
		"never forgets a team that plays again in the same event of %s",
		(id) => {
			/** The split of a league, or the whole of an international. */
			const eventOf = ({ graph }: RunningSeason, at: StageRef) =>
				`${at.competition}/${graph.nodes.get(stageKey(at))?.stage.name?.split}`;
			const seasons = daysOf(id);
			const last = seasons.at(-1) as RunningSeason;
			// A tiebreaker is known only once a table ends level.
			const played = projectSchedule(last).filter(
				({ round }) => round?.kind !== "tiebreaker",
			);
			let again = 0;
			const missing: string[] = [];
			for (const season of seasons) {
				const today =
					projectSchedule(season).find(({ status }) => status !== "played")
						?.day ?? 999;
				const at = { past: new Set<string>(), next: new Map<string, string>() };
				for (const slot of played)
					for (const team of slot.teams) {
						const key = `${team} ${eventOf(last, slot)}`;
						if (slot.day < today) at.past.add(key);
						else at.next.set(key, team as string);
					}
				for (const [key, team] of at.next) {
					if (!at.past.has(key)) continue;
					again++;
					const events = stagesAhead(season, team).map((stage) =>
						eventOf(season, stage),
					);
					if (!events.includes(key.slice(team.length + 1)))
						missing.push(`day ${today}: ${key}`);
				}
			}
			expect(again).toBeGreaterThan(0);
			expect(missing).toEqual([]);
		},
	);
});
