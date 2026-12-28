import {
	careerFacts,
	checkSavedCareer,
	PLAYER_ATTRIBUTES,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { playerValueAtPeak } from "../market/value";
import { agePeak, developmentAge, roleMedianAges } from "../players/age";
import * as yearly from "../players/development";
import { levelAfter } from "../players/level";
import type { Career } from "./career";
import { type Fact, reread } from "./career.fixtures";
import { marketOf } from "./market.fixtures";
import { appraiserOf } from "./market-appraisal";
import { everyone, leagueOf, playerIn } from "./market-people";
import { ageOf, valueIn } from "./market-value";
import { playYear } from "./market-years.fixtures";
import { careerRecords, NO_ROWS } from "./player-record";
import { developSquads } from "./player-years";
import { careerOf, firstYear, stillPreseason } from "./player-years.fixtures";
import { recentHonours } from "./recent-honours";
import { careerContent, parseCareer, saveCareer } from "./saved-career";
import { reopened } from "./staff-market.fixtures";

// Plan 16, E11 to E15 (#1432): each preseason from the second season on, the
// players of the career are a year older.

vi.mock("../players/development", { spy: true });
afterEach(() => vi.clearAllMocks());

const YEARS = "players.developed";
const developed = (facts: readonly Fact[]) =>
	facts.filter(({ type }) => type === YEARS);

const runningOf = (career: Career) => {
	const { season } = career.season;
	if (!season) throw new Error("no season");
	return season;
};
const attributesIn = ({ match }: Career["content"]) =>
	new Map(match.players.map(({ id, attributes }) => [id, attributes]));
const levelsIn = ({ content }: Career["content"]) =>
	new Map(content.players.map(({ id, level }) => [id, level]));

/** The career after `years` preseasons in a row, with the facts of each. */
function preseasons(career: Career, years: number) {
	let now = career;
	const facts: Fact[] = [];
	for (let year = 0; year < years; year++) {
		const season = runningOf(now);
		const next = { ...season, year: season.year + 1 };
		const aged = developSquads(now, next);
		facts.push(...(aged.facts as Fact[]));
		now = {
			...now,
			development: aged.development,
			season: { ...now.season, season: { ...next, content: aged.content } },
		};
	}
	return { career: now, facts };
}

describe("the first preseason (E11)", () => {
	it("makes everyone a year older, as their curve, peak and work ethic say", () => {
		const game = firstYear();
		const { content } = careerOf(game);
		game.send("career.nextSeason", {});
		const career = careerOf(game);
		const { players } = content.content;
		const today = "2027-01-15";
		const medians = roleMedianAges(players, today);
		const season = runningOf(career);
		const now = attributesIn(season.content);
		const levels = new Map(everyone(season).map((p) => [p.id, p.level]));
		const before = attributesIn(content);
		expect(before.size).toBeGreaterThan(20);
		for (const player of players) {
			const attributes = before.get(player.id);
			if (!attributes) continue;
			const { role, level, id } = player;
			const year = yearly.developPlayer({
				role,
				level,
				attributes,
				remainders: {},
				age: developmentAge(player, today, medians).age,
				peak: agePeak(7, id),
				trained: 0,
			});
			expect([id, now.get(id)]).toEqual([id, year.attributes]);
			expect(career.development.get(id)).toEqual({
				attributes: year.attributes,
				remainders: year.remainders,
				levels: [year.level],
			});
			expect(levels.get(id)).toBe(year.level);
		}
	});

	it("tells once whoever changed, with what each change comes from", () => {
		const game = firstYear();
		const { content } = careerOf(game);
		const facts = game.send("career.nextSeason", {});
		const [fact, ...others] = developed(facts);
		expect(others).toEqual([]);
		expect(careerFacts.schema.safeParse(fact).error).toBeUndefined();
		const rows = (fact?.players ?? []) as {
			player: string;
			level: number;
			estimated?: true;
			attributes: Record<string, number[]>;
		}[];
		const told = new Map(rows.map((row) => [row.player, row]));
		const { development } = careerOf(game);
		for (const [id, before] of attributesIn(content)) {
			const now = development.get(id);
			if (!now) throw new Error(`${id} has not aged`);
			const changed = PLAYER_ATTRIBUTES.filter(
				(key) => now.attributes[key] !== before[key],
			);
			const row = told.get(id);
			expect(Object.keys(row?.attributes ?? {})).toEqual(changed);
			if (!row) continue;
			expect(row.level).toBe(now.levels.at(-1));
			for (const key of changed) {
				const [value, ...causes] = row.attributes[key] ?? [];
				expect(value).toBe(now.attributes[key]);
				// From no remainder, the causes are all the change and what is left.
				expect(causes.reduce((sum, cause) => sum + cause, 0)).toBe(
					(now.attributes[key] - before[key]) * 100 +
						(now.remainders[key] ?? 0),
				);
			}
		}
		const [unknown] = content.content.players;
		expect(told.get(unknown?.id ?? "")).toMatchObject({ estimated: true });
		expect(
			[...told.values()].filter(({ estimated }) => estimated),
		).toHaveLength(1);
	});

	it("keeps the hundredths of whoever changes nothing that is seen", () => {
		const career = careerOf(firstYear());
		const [first] = career.content.match.players;
		if (!first) throw new Error("no players");
		vi.mocked(yearly.developPlayer).mockReturnValueOnce({
			attributes: first.attributes,
			remainders: { lanes: 40 },
			level: 80,
			causes: { lanes: { age: 40, workEthic: 0, ceiling: 0, training: 0 } },
		});
		const { development, facts } = developSquads(career, {
			...runningOf(career),
			year: 2027,
		});
		const id = career.content.content.players[0]?.id ?? "";
		expect(development.get(id)?.remainders).toEqual({ lanes: 40 });
		const told = facts[0]?.players as { player: string }[];
		expect(told.map(({ player }) => player)).not.toContain(id);
		expect(told.length).toBeGreaterThan(0);
	});

	it("comes after the day it opens on and before anything that reads a level", () => {
		const types = firstYear()
			.send("career.nextSeason", {})
			.map(({ type }) => type);
		const at = types.indexOf(YEARS);
		expect(types.indexOf("career.dayReached")).toBeLessThan(at);
		for (const type of ["finance.budgetSet", "contract.renewed"])
			expect(types.indexOf(type)).toBeGreaterThan(at);
	});
});

it("has nobody older in the season a career starts with (E13)", () => {
	const career = careerOf(firstYear());
	expect(career.development.size).toBe(0);
	expect(runningOf(career).content).toBe(career.content);
});

it("never changes the career's own copy of the content", () => {
	const game = firstYear();
	const { content } = careerOf(game);
	const bytes = careerContent(game.session().state);
	game.send("career.nextSeason", {});
	playYear(game);
	game.send("career.nextSeason", {});
	const career = careerOf(game);
	expect(career.content).toBe(content);
	expect(runningOf(career).content.roster?.original).toBe(content);
	expect(careerContent(game.session().state)).toBe(bytes);
});

describe("closing and opening the career again (E12)", () => {
	/** Two preseasons in a row, `reopen`ing the career around each. */
	function twoYears(reopen: boolean) {
		const game = firstYear();
		const told: Fact[] = [...game.played];
		const again = () => {
			if (!reopen) return;
			const session = game.session();
			const { setup } = session.state;
			const state = { ...reopened({ ...game, told }), setup };
			game.restore({ ...session, state });
		};
		for (let year = 0; year < 2; year++) {
			again();
			told.push(...game.send("career.nextSeason", {}));
			again();
			// Whoever moves after a preseason keeps his years.
			if (!year) told.push(...playYear(game));
		}
		const { development, season } = careerOf(game);
		return {
			facts: developed(told),
			development,
			content: season.season?.content,
		};
	}

	it("gives what going on without closing it gives", () => {
		expect(twoYears(true)).toEqual(twoYears(false));
	});

	it("writes the same bytes, which the check of a saved career accepts", () => {
		const game = firstYear();
		game.send("career.nextSeason", {});
		const { state } = game.session();
		const saved = saveCareer(state).state;
		expect(saveCareer(reread(state)).state).toBe(saved);
		const parsed = () =>
			parseCareer({ content: careerContent(state), state: saved, series: [] });
		expect(checkSavedCareer(parsed())).toBeDefined();
		const other = parsed();
		const rows = (other.state as { development: unknown[][] }).development;
		if (rows[0]) rows[0][0] = "nobody";
		expect(checkSavedCareer(other)).toBeUndefined();
	});
});

describe("when nobody has moved", () => {
	const moves = ["market.transferred", "contract.expired"];

	it("opens again with everyone as old as he was (E12)", () => {
		const game = stillPreseason();
		expect(game.opened.filter(({ type }) => moves.includes(type))).toEqual([]);
		const { state } = game.session();
		const { content } = runningOf(careerOf(game));
		expect(attributesIn(content)).not.toEqual(
			attributesIn(careerOf(game).content),
		);
		const read = reread(state).career;
		expect(read && runningOf(read).content).toEqual(content);
	});

	it("shows the database as the preseason left everyone", () => {
		const game = stillPreseason();
		const { development, content } = careerOf(game);
		const { players } = game.query("content.database", {}) as {
			players: { id: string; level: number }[];
		};
		const levels = new Map(players.map(({ id, level }) => [id, level]));
		expect(levels.size).toBe(players.length);
		for (const [id, { levels: own }] of development)
			expect([id, levels.get(id)]).toEqual([id, own.at(-1)]);
		expect(levels).not.toEqual(levelsIn(content));
	});
});

describe("his market value", () => {
	it("starts from the hundredths he keeps, and is seen as a range", () => {
		const game = stillPreseason();
		const state = marketOf(game);
		const { development } = state.career;
		let different = 0;
		for (const { id } of everyone(state.season)) {
			const player = playerIn(state, id as never);
			const own = development.get(id);
			if (!player?.team || !own) continue;
			const league = leagueOf(state, player.team);
			const worth = (remainders: typeof own.remainders) =>
				playerValueAtPeak(
					{
						...player,
						league,
						remainders,
						attributes: own.attributes,
						age: ageOf(state, player),
						form: null,
						...recentHonours(state, id),
					},
					0,
				).value;
			const value = valueIn(state, player, league);
			expect([id, value]).toEqual([id, worth(own.remainders)]);
			if (value !== worth({})) different++;
			const seen = appraiserOf(state)(id, value);
			expect(seen.min).toBeLessThan(seen.max);
		}
		expect(different).toBeGreaterThan(0);
	});
});

describe("his level", () => {
	it("comes from the content's, however many years go by", async () => {
		const start = careerOf(firstYear());
		await fc.assert(
			fc.property(fc.integer({ min: 1, max: 15 }), (years) => {
				const { career } = preseasons(start, years);
				const opening = attributesIn(career.content);
				for (const { id, role, level } of career.content.content.players) {
					const now = career.development.get(id);
					const before = opening.get(id);
					if (!now || !before) continue;
					expect(now.levels).toHaveLength(years);
					expect(now.levels.at(-1)).toBe(
						levelAfter(role, level, before, now.attributes),
					);
				}
			}),
			{ numRuns: 8 },
		);
	});

	it("is kept for each season, and the best of them counts for his fame", () => {
		const start = careerOf(firstYear());
		const id = "forge-mid";
		const opening = levelsIn(start.content).get(id) ?? 0;
		const { career } = preseasons(start, 3);
		const own = career.development.get(id);
		if (!own) throw new Error("he has not aged");
		const known = new Map(career.development).set(id, {
			...own,
			levels: [99, 85, 80],
		});
		const season = runningOf(career);
		const content = {
			...season.content,
			content: {
				...season.content.content,
				players: season.content.content.players.map((player) =>
					player.id === id ? { ...player, level: 80 } : player,
				),
			},
		};
		const aged = {
			...career,
			development: known,
			season: { ...career.season, season: { ...season, content } },
		};
		expect(careerRecords(aged, NO_ROWS)?.(id)).toMatchObject({
			level: 80,
			pastLevels: [opening, 99, 85],
			record: { peakLevel: 99 },
		});
	});

	it("is the opening one in the seasons a saved career played before its years", () => {
		const start = careerOf(firstYear());
		const season = runningOf(start);
		// Its third season is the first preseason with the curves.
		const old = {
			...start,
			season: { ...start.season, season: { ...season, year: 2028 } },
		};
		const { career } = preseasons(old, 1);
		const opening = levelsIn(start.content).get("forge-mid");
		expect(careerRecords(career, NO_ROWS)?.("forge-mid").pastLevels).toEqual([
			opening,
			opening,
			opening,
		]);
	});
});

it("goes once through each player (E15)", () => {
	const career = careerOf(firstYear());
	const season = runningOf(career);
	vi.clearAllMocks();
	const { development } = developSquads(career, { ...season, year: 2027 });
	expect(development.size).toBe(attributesIn(career.content).size);
	expect(yearly.developPlayer).toHaveBeenCalledTimes(development.size);
});

it("plays on with whoever the market moved, as old as he is (E14)", () => {
	const game = firstYear();
	game.send("career.nextSeason", {});
	const { development } = careerOf(game);
	game.move({
		type: "market.transferred",
		player: "shoal-sub",
		from: "shoal",
		to: "forge",
	});
	const { content } = runningOf(careerOf(game));
	for (const [id, attributes] of attributesIn(content))
		expect([id, attributes]).toEqual([id, development.get(id)?.attributes]);
	for (const { id, level } of content.roster?.players ?? [])
		expect([id, level]).toEqual([
			id,
			development.get(id)?.levels.at(-1) ?? levelsIn(content).get(id),
		]);
});
