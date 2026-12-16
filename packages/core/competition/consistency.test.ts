import {
	competitionViews,
	matchView,
	ROLES,
	type ScheduleView,
	type StandingsView,
} from "@rift-legends/contracts";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { packagedMatchContent } from "../content";
import { accepted, client } from "./season.fixtures";

// Plan 44, C1 to C8: whatever the seed, a season played to its end gives
// tables, brackets and a schedule that agree with the series it played.

type Core = ReturnType<typeof client>;

function ask(core: Core, kind: string, params: object): unknown {
	const result = core.query(kind, params);
	if (!result.ok || !("view" in result))
		throw new Error(`${kind}: ${JSON.stringify(result)}`);
	return result.view;
}

const overview = (core: Core) =>
	competitionViews.overview.parse(ask(core, "season.overview", {}));

function playToTheEnd(core: Core) {
	for (let day = overview(core).day; day !== null; day = overview(core).day) {
		accepted(core.send("season.playDay", { day }));
	}
}

/** The fictional exhibition: a round robin, then a single-elimination playoff. */
function exhibition(seed: number) {
	const core = client();
	const body = ask(core, "season.exhibition", {
		content: "fictional",
	}) as object;
	accepted(core.send("season.create", { ...body, seed }));
	return core;
}

const window = (startWeek: number, weeks: number) => ({
	startWeek,
	weeks,
	matchDays: 2,
	maxSeriesPerDay: 4,
});

/** The packaged teams in a Swiss stage, then a double-elimination playoff. */
function swissAndDouble(seed: number) {
	const ids = packagedMatchContent.teams.map(({ id }) => id);
	const core = client();
	accepted(
		core.send("season.create", {
			year: 2026,
			seed,
			teams: ids.map((id, index) => ({
				id,
				competition: "cup",
				region: index % 2 ? "east" : "west",
				rank: index + 1,
			})),
			competitions: [
				{
					id: "cup",
					kind: "league",
					verified: false,
					tiebreakerBestOf: 3,
					fearless: "hard",
					tiebreak: ["seriesWins", "gameDiff", "headToHead", "draw"],
					stages: [
						{
							id: "swiss",
							window: window(1, 3),
							entrants: { kind: "fixed", teams: ids },
							play: {
								type: "swiss",
								size: ids.length,
								wins: 2,
								losses: 2,
								bestOf: 1,
								decisiveBestOf: 3,
								round1: "pots",
								avoid: ["region", "rematch"],
							},
						},
						{
							id: "playoffs",
							window: window(5, 2),
							entrants: { kind: "standing", stage: "swiss", from: 1, to: 4 },
							play: {
								type: "doubleElim",
								size: 4,
								upper: [3, 3],
								lower: [3, 5],
								drop: [[0, 0], [1]],
								lowerSeeds: [],
								grandFinal: 5,
								reset: false,
							},
						},
					],
				},
			],
		}),
	);
	return core;
}

/** Games a team must win to take a series of `bestOf`. */
const needed = (bestOf: number) => (bestOf + 1) / 2;

type Slot = ScheduleView[number];

/** C1: a played series has two teams, a score that ends it and its winner. */
function checkSlot(slot: Slot) {
	if (slot.status !== "played") return;
	const [a, b] = slot.teams;
	const score = slot.score;
	expect(a && b && score && slot.bestOf, slot.id).toBeTruthy();
	if (!a || !b || !score || !slot.bestOf) return;
	expect(a).not.toBe(b);
	const [high, low] = score[0] > score[1] ? score : [score[1], score[0]];
	expect(high, slot.id).toBe(needed(slot.bestOf));
	expect(low, slot.id).toBeLessThan(needed(slot.bestOf));
	expect(slot.winner, slot.id).toBe(score[0] > score[1] ? a : b);
}

/** C2: no team plays twice the same day, nor twice in one round of a stage. */
function checkOnce(slots: readonly Slot[]) {
	const groups = new Map<string, string[]>();
	for (const slot of slots) {
		const keys = [`day ${slot.day}`];
		if (slot.round) {
			const { kind, n } = slot.round;
			keys.push(`${slot.competition}/${slot.stage}/${kind}/${n ?? ""}`);
		}
		for (const key of keys) {
			const teams = groups.get(key) ?? [];
			teams.push(...slot.teams.filter((team) => team !== null));
			groups.set(key, teams);
		}
	}
	for (const [key, teams] of groups)
		expect(teams.length, key).toBe(new Set(teams).size);
}

/** C3: each row of a table is the sum of the team's series in the stage. */
function checkTable(
	table: Pick<StandingsView, "rows">,
	slots: readonly Slot[],
	where: string,
) {
	const played = slots.filter(
		(slot) => slot.status === "played" && slot.round?.kind !== "tiebreaker",
	);
	for (const row of table.rows) {
		const own = played.filter((slot) => slot.teams.includes(row.team));
		const index = (slot: Slot) => slot.teams.indexOf(row.team);
		const won = own.filter((slot) => slot.winner === row.team);
		expect(
			{
				seriesWins: row.seriesWins,
				seriesLosses: row.seriesLosses,
				gameWins: row.gameWins,
				gameLosses: row.gameLosses,
			},
			`${where} ${row.team}`,
		).toEqual({
			seriesWins: won.length,
			seriesLosses: own.length - won.length,
			gameWins: own.reduce((n, s) => n + (s.score?.[index(s)] ?? 0), 0),
			gameLosses: own.reduce((n, s) => n + (s.score?.[1 - index(s)] ?? 0), 0),
		});
	}
	const sum = (key: "seriesWins" | "seriesLosses") =>
		table.rows.reduce((n, row) => n + row[key], 0);
	expect(sum("seriesWins"), where).toBe(sum("seriesLosses"));
	expect(
		table.rows.map((row) => row.rank),
		where,
	).toEqual(table.rows.map((_, i) => i + 1));
}

/** C4: a bracket agrees with its schedule and crowns its last winner. */
function checkBracket(
	bracket: ReturnType<typeof competitionViews.bracket.parse>,
	slots: readonly Slot[],
	where: string,
) {
	const rounds = new Map<string, string[]>();
	for (const match of bracket.matches) {
		const key = `${match.side} ${match.round}`;
		const teams = [match.teamA, match.teamB].filter((t) => t !== null);
		rounds.set(key, [...(rounds.get(key) ?? []), ...teams]);
		if (match.status !== "done") continue;
		expect(match.teamA && match.teamB, match.id).toBeTruthy();
		expect([match.teamA, match.teamB], match.id).toContain(match.winner);
		expect([match.teamA, match.teamB], match.id).toContain(match.loser);
		expect(match.winner, match.id).not.toBe(match.loser);
		const slot = slots.find((s) => s.match === match.id);
		expect(slot?.status, match.id).toBe("played");
		expect(slot?.winner, match.id).toBe(match.winner);
		const score = slot?.score ?? [0, 0];
		expect(match.score, match.id).toEqual(
			slot?.teams[0] === match.teamA ? score : [score[1], score[0]],
		);
	}
	for (const [key, teams] of rounds)
		expect(teams.length, `${where} ${key}`).toBe(new Set(teams).size);
	const last = bracket.matches.filter((m) => m.status === "done").at(-1);
	expect(bracket.champion, where).toBe(last?.winner);
}

/** C5: a Swiss team's balance is the sum of its series, round by round. */
function checkSwiss(swiss: NonNullable<StandingsView["swiss"]>, where: string) {
	for (const round of swiss.rounds) {
		const teams = round.series.flatMap((series) => series.teams);
		expect(teams.length, `${where} round ${round.round}`).toBe(
			new Set(teams).size,
		);
	}
	const series = swiss.rounds.flatMap((round) => round.series);
	for (const team of swiss.teams) {
		const own = series.filter((s) => s.teams.includes(team.team) && s.winner);
		const wins = own.filter((s) => s.winner === team.team).length;
		expect({ wins: team.wins, losses: team.losses }, team.team).toEqual({
			wins,
			losses: own.length - wins,
		});
		const status =
			wins === swiss.wins
				? "qualified"
				: own.length - wins === swiss.losses
					? "eliminated"
					: "active";
		expect(team.status, `${where} ${team.team}`).toBe(status);
	}
}

/** C6: the teams of a stage fed by a table are the places that lead there. */
function checkPlaces(
	core: Core,
	competition: string,
	from: StandingsView,
	into: string,
) {
	const places = from.destinations.filter(
		(d) => d.competition === competition && d.stage === into,
	);
	const expected = places.flatMap((d) =>
		from.rows.slice(d.from - 1, d.to).map((row) => row.team),
	);
	const bracket = competitionViews.bracket.parse(
		ask(core, "competition.bracket", { competition, stage: into }),
	);
	const entered = bracket.matches.flatMap((match) =>
		match.from.flatMap((slot, i) => {
			const team = i === 0 ? match.teamA : match.teamB;
			return slot.kind === "seed" && team ? [team] : [];
		}),
	);
	expect([...entered].sort(), `${competition}/${into}`).toEqual(
		[...expected].sort(),
	);
}

/** C7: each game of a series, as `season.matchView` replays it, gives its score. */
function checkGames(core: Core, slot: Slot) {
	const [a, b] = slot.teams;
	const score = slot.score ?? [0, 0];
	const winners = Array.from({ length: score[0] + score[1] }, (_, i) => {
		const view = matchView.parse(
			ask(core, "season.matchView", { series: slot.id, game: i + 1 }),
		);
		const ended = view.facts.find((f) => f.type === "match.ended");
		return ended?.type === "match.ended" ? ended.winner : null;
	});
	expect(
		[a, b].map((team) => winners.filter((w) => w === team).length),
		slot.id,
	).toEqual(score);
}

/**
 * C8: the pick records before a series add up every game of the other series
 * of its competition, five champions a side.
 */
function checkPickRecords(core: Core, slot: Slot, slots: readonly Slot[]) {
	const records = competitionViews.pickRecords.parse(
		ask(core, "competition.pickRecords", { series: slot.id }),
	);
	const games = slots
		.filter((s) => s.competition === slot.competition && s.id !== slot.id)
		.reduce((n, s) => n + (s.score?.[0] ?? 0) + (s.score?.[1] ?? 0), 0);
	const total = (key: "won" | "lost") =>
		records.champions.reduce((n, row) => n + row[key], 0);
	expect({ won: total("won"), lost: total("lost") }, slot.id).toEqual({
		won: games * ROLES.length,
		lost: games * ROLES.length,
	});
	for (const row of records.champions) {
		const players = records.players.filter((p) => p.champion === row.champion);
		const sum = (key: "won" | "lost") =>
			players.reduce((n, p) => n + p[key], 0);
		expect({ won: sum("won"), lost: sum("lost") }, row.champion).toEqual({
			won: row.won,
			lost: row.lost,
		});
	}
}

/** Every invariant over every stage of a finished season; says what it read. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function checkSeason(core: Core) {
	const read: string[] = [];
	const slots = competitionViews.schedule.parse(
		ask(core, "competition.schedule", {}),
	);
	expect(slots.length).toBeGreaterThan(0);
	for (const slot of slots) {
		checkSlot(slot);
		expect(slot.status, slot.id).toBe("played");
		checkGames(core, slot);
		checkPickRecords(core, slot, slots);
	}
	checkOnce(slots);
	for (const competition of overview(core).competitions) {
		expect(competition.status).toBe("finished");
		let table: StandingsView | null = null;
		for (const stage of competition.stages) {
			const where = `${competition.id}/${stage.stage}`;
			const own = slots.filter(
				(s) => s.competition === competition.id && s.stage === stage.stage,
			);
			const ref = { competition: competition.id, stage: stage.stage };
			if (stage.play === "singleElim" || stage.play === "doubleElim") {
				const bracket = competitionViews.bracket.parse(
					ask(core, "competition.bracket", ref),
				);
				checkBracket(bracket, own, where);
				read.push("bracket");
				if (table) {
					checkPlaces(core, competition.id, table, stage.stage);
					read.push("places");
				}
				if (stage === competition.stages.at(-1))
					expect(competition.champion, where).toBe(bracket.champion);
				continue;
			}
			table = competitionViews.standings.parse(
				ask(core, "competition.standings", ref),
			);
			checkTable(table, own, where);
			read.push("table");
			if (table.swiss) {
				checkSwiss(table.swiss, where);
				read.push("swiss");
			}
			if (stage === competition.stages.at(-1))
				expect(competition.champion, where).toBe(table.rows[0]?.team);
		}
	}
	return read;
}

const seed = fc.integer({ min: 0, max: 2 ** 32 - 1 });

describe("a season played to its end (plan 44)", () => {
	test("C1-C8: a round robin and its playoff agree with every series", () => {
		fc.assert(
			fc.property(seed, (s) => {
				const core = exhibition(s);
				playToTheEnd(core);
				expect(checkSeason(core)).toEqual(["table", "bracket", "places"]);
			}),
			{ numRuns: 3 },
		);
	}, 120_000);

	test("C1-C8: a Swiss stage and its double elimination agree with every series", () => {
		fc.assert(
			fc.property(seed, (s) => {
				const core = swissAndDouble(s);
				playToTheEnd(core);
				expect(checkSeason(core)).toEqual([
					"table",
					"swiss",
					"bracket",
					"places",
				]);
			}),
			{ numRuns: 3 },
		);
	}, 120_000);
});
