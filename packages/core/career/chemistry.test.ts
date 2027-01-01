import {
	checkSavedCareer,
	marketOutlook,
	playerId,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
	afterMaps,
	NEW_PAIR,
	pairKey,
	seriesToReach,
} from "../competition/chemistry";
import { closedSeriesMatch } from "../competition/season-records";
import { loadRealContent } from "../content";
import { idiv } from "../math/int";
import { careerCore, playToTheEnd, reread } from "./career.fixtures";
import { marketCareer, marketContent, marketOf } from "./market.fixtures";
import { starterChange } from "./market-chemistry";
import { playerIn } from "./market-people";
import { squadsOf } from "./market-squads";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";

function start() {
	const game = careerCore();
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	return game;
}

type Game = ReturnType<typeof start>;

function simulate(game: Game) {
	while (!game.season()?.season?.pending)
		game.send("season.playDay", { day: game.query("season.overview", {}).day });
	const series = game.season()?.season?.pending;
	if (!series) throw new Error("no pending series");
	const facts = game.send("season.simulateSeries", { series });
	const record = game.season()?.season?.records.get(series);
	if (!record) throw new Error("no record");
	return { record, facts };
}

function chemistry(game: Game, team = "forge") {
	return game.query("team.profile", { team }).chemistry as {
		a: string;
		b: string;
		value: number;
	}[];
}

const COMPATRIOTS = [{ nationality: "KR" }, { nationality: "KR" }] as const;
const FOREIGNERS = [{ nationality: "KR" }, { nationality: "ES" }] as const;

/** What the user sees of a pair at `value` after some maps together. */
const grown = (
	[a, b]: typeof COMPATRIOTS | typeof FOREIGNERS,
	value: number,
	maps: number,
) => idiv(afterMaps(a, b, value * 100, maps), 100);

/** What the career keeps of a pair, in hundredths. */
const stored = (game: ReturnType<typeof start>, a: string, b: string) =>
	game.season()?.season?.content.pairs?.get(pairKey(a, b));

it("grows only the official starters of both clubs and replays the second series after reopening", () => {
	const game = start();
	const initial = game.season()?.season?.content.pairs;
	const { record } = simulate(game);
	const count = record.games.length;
	const bot = afterMaps(...FOREIGNERS, 6_000, count);
	expect(stored(game, "forge-bot", "forge-support")).toBe(bot);
	expect(stored(game, "forge-top", "forge-jungle")).toBe(
		afterMaps(...COMPATRIOTS, 7_000, count),
	);
	const other = record.teams.find((team) => team !== "forge") ?? "";
	expect(
		chemistry(game, other).some(
			({ a, b }) =>
				(stored(game, a, b) ?? 0) > (initial?.get(pairKey(a, b)) ?? 0),
		),
	).toBe(true);
	const second = simulate(game);
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
	const career = game.session().state.career;
	const replay = career?.season.season?.records.get(second.record.id);
	if (!career || !replay) throw new Error("missing series");
	const params = { series: replay.id, game: 1 };
	const view = game.query("season.matchView", params);
	expect(view).toEqual(closedSeriesMatch(career.content, replay, params));
	const ended = second.facts.find((f) => f.type === "match.ended");
	if (!ended) throw new Error("no game played");
	const { position: _, ...result } = ended;
	expect(view.facts).toContainEqual(result);
	expect(stored(game, "forge-bot", "forge-support")).toBe(
		afterMaps(...FOREIGNERS, bot, replay.games.length),
	);
});

it("does not award maps retrospectively when a pre-growth career reopens", () => {
	const game = start();
	const bot = () => stored(game, "forge-bot", "forge-support");
	simulate(game);
	const session = game.session();
	const { state, series } = saveCareer(session.state);
	const saved = checkSavedCareer(
		parseCareer({
			content: careerContent(session.state),
			state,
			series: series.map(({ id, record }) => {
				const { pairValues: _, ...old } = JSON.parse(record);
				return { id, record: JSON.stringify(old) };
			}),
		}),
	);
	if (!saved) throw new Error("unreadable career");
	game.restore({ ...session, state: readCareer(session.state.setup, saved) });
	expect(bot()).toBe(6_000);
	simulate(game);
	expect(bot()).toBeGreaterThan(6_000);
});

it("previews only a real change of starter including both jungle partners and a returning pair", () => {
	const game = marketCareer({ team: "shoal" });
	const preview = (player: string) =>
		marketOutlook.parse(game.query("market.outlook", { player })).chemistry;
	expect(preview("forge-sub")).toBeUndefined();
	expect(preview("forge-jungle")).toMatchObject({
		role: "jungle",
		outgoing: "shoal-jungle",
		incoming: "forge-jungle",
		lost: [
			{ partner: "shoal-top", role: "top" },
			{ partner: "shoal-mid", role: "mid" },
		],
		recovered: [],
	});
	expect(preview("shoal-top")).toMatchObject({
		outgoing: "shoal-top",
		incoming: "shoal-sub",
		lost: [{ partner: "shoal-jungle" }],
	});
	game.move({
		type: "market.transferred",
		player: "forge-top",
		from: "forge",
		to: "shoal",
	});
	expect(preview("forge-top")).toMatchObject({
		lost: [],
		recovered: [{ partner: "shoal-jungle", value: 45 }],
	});
});

it("counts the maps the user drafts as those it does not", () => {
	const drafted = start();
	const own = () =>
		[...(drafted.season()?.season?.records.values() ?? [])].filter(
			({ teams }) => teams.includes("forge"),
		);
	playToTheEnd(
		drafted,
		"forge",
		() => 50,
		() => own().length > 0,
	);
	const [record, ...others] = own();
	expect(others).toHaveLength(0);
	// It has its timeline: nothing to play again.
	expect(record).toMatchObject({ pairValues: [], timeline: {} });
	expect(stored(drafted, "forge-bot", "forge-support")).toBe(
		afterMaps(...FOREIGNERS, 6_000, record?.games.length ?? 0),
	);
});

it("starts a new pair at 40 and keeps what it earned after a separation", () => {
	const game = start();
	const swap = [
		{
			type: "market.transferred",
			player: "shoal-top",
			from: "shoal",
			to: "forge",
		},
		{
			type: "market.transferred",
			player: "forge-top",
			from: "forge",
			to: "shoal",
		},
	];
	game.move(...swap);
	const pair = () =>
		chemistry(game).find((p) => p.a === "shoal-top" && p.b === "forge-jungle");
	expect(pair()?.value).toBe(NEW_PAIR);
	const { record } = simulate(game);
	const earned = grown(FOREIGNERS, NEW_PAIR, record.games.length);
	expect(earned).toBeGreaterThan(NEW_PAIR);
	expect(pair()?.value).toBe(earned);
	game.move(...swap.map((move) => ({ ...move, from: move.to, to: move.from })));
	expect(pair()).toBeUndefined();
	game.move(...swap);
	expect(pair()?.value).toBe(earned);
});

it("starts at the lowest of the real data", () => {
	const values = loadRealContent().match.teams.flatMap(({ chemistry }) =>
		chemistry.map(({ value }) => value),
	);
	expect(NEW_PAIR).toBe(40);
	expect(values.sort((a, b) => a - b)[0]).toBe(NEW_PAIR);
});

it("grows fast at first and takes years to reach the cap", () => {
	const after = (pair: typeof COMPATRIOTS | typeof FOREIGNERS) =>
		[1, 12, 24, 60, 92, 184, 276].map((maps) => grown(pair, NEW_PAIR, maps));
	expect(after(FOREIGNERS)).toEqual([41, 53, 59, 66, 69, 71, 73]);
	expect(after(COMPATRIOTS)).toEqual([42, 56, 61, 68, 70, 72, 73]);
});

it("never falls, passes the cap or speeds up, whatever the order", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 10_000 }),
			fc.integer({ min: 0, max: 400 }),
			fc.integer({ min: 0, max: 400 }),
			fc.boolean(),
			(value, first, second, shared) => {
				const [a, b] = shared ? COMPATRIOTS : FOREIGNERS;
				const next = afterMaps(a, b, value, first);
				expect(next).toBe(afterMaps(b, a, value, first));
				// A series or another cut of the same maps gives the same.
				const last = afterMaps(a, b, next, second);
				expect(last).toBe(afterMaps(a, b, value, first + second));
				expect(last).toBeGreaterThanOrEqual(value);
				if (value >= 7_500) {
					expect(last).toBe(value);
					return;
				}
				expect(last).toBeLessThanOrEqual(7_500);
				expect(next).toBeGreaterThanOrEqual(
					afterMaps(...FOREIGNERS, value, first),
				);
				const map = (from: number) => afterMaps(a, b, from, 1) - from;
				expect(map(value)).toBeGreaterThan(0);
				expect(map(next)).toBeLessThanOrEqual(map(value));
			},
		),
	);
	expect(pairKey("a", "b")).toBe(pairKey("b", "a"));
});

it("previews promoting a substitute without selling the starter", () => {
	const state = marketOf(marketCareer());
	const [sub] = squadsOf(state).sparesOf("forge");
	expect(starterChange(state, "top", sub)).toMatchObject({
		outgoing: "forge-top",
		incoming: "forge-sub",
		lost: [{ partner: "forge-jungle", value: 70, target: 70, series: 34 }],
		recovered: [],
	});
});

it("counts a pair without data as a new one, also in an older save", () => {
	const original = marketContent()();
	const teams = original.match.teams.map((team) =>
		team.id === "forge" ? { ...team, chemistry: [] } : team,
	);
	const game = careerCore({
		fictional: () => ({ ...original, match: { ...original.match, teams } }),
	});
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
	const values = () => chemistry(game).map(({ value }) => value);
	expect(values()).toEqual([NEW_PAIR, NEW_PAIR, NEW_PAIR]);
	const { record } = simulate(game);
	expect(values().every((value) => value > NEW_PAIR)).toBe(true);
	expect(
		game.query("season.matchView", { series: record.id, game: 1 }),
	).toMatchObject({ game: 1 });
});

it("warns only of what the new pair does not have yet", () => {
	const state = marketOf(marketCareer());
	const { starters } = squadsOf(state).clubs.get("forge") ?? {};
	const [top, jungle] = [starters?.get("top"), starters?.get("jungle")];
	const [sub] = squadsOf(state).sparesOf("forge");
	if (!top || !jungle || !sub) throw new Error("no lineup");
	const change = (before: number, after: number) => {
		const pairs = new Map([
			[pairKey(top.id, jungle.id), before * 100],
			[pairKey(sub.id, jungle.id), after * 100],
		]);
		const content = { ...state.season.content, pairs };
		const season = { ...state.season, content };
		return {
			lost: (incoming?: typeof sub) =>
				starterChange({ ...state, season }, "top", incoming)?.lost,
		};
	};
	// They never played together: there is nothing to lose.
	expect(change(NEW_PAIR, NEW_PAIR).lost(sub)).toEqual([]);
	expect(change(NEW_PAIR, NEW_PAIR).lost()).toEqual([]);
	expect(change(60, 65).lost(sub)).toEqual([]);
	// Nobody gets above the cap by playing.
	expect(change(85, 75).lost(sub)).toEqual([]);
	expect(change(85, 74).lost(sub)).toMatchObject([
		{ value: 85, target: 75, series: seriesToReach(sub, jungle, 74, 75) },
	]);
	expect(change(60, NEW_PAIR).lost()).toMatchObject([
		{ value: 60, target: 60, series: null },
	]);
});

it("loses nothing by filling an empty slot", () => {
	const game = marketCareer();
	const leaving = ["forge-top", "forge-sub"].map((player) => ({
		type: "market.transferred",
		player,
		from: "forge",
		to: "shoal",
	}));
	game.move(...leaving);
	const state = marketOf(game);
	const incoming = playerIn(state, playerId.parse("forge-top"));
	const pairs = new Map([[pairKey("forge-top", "forge-jungle"), 3_000]]);
	const content = { ...state.season.content, pairs };
	const season = { ...state.season, content };
	expect(starterChange({ ...state, season }, "top", incoming)).toMatchObject({
		outgoing: null,
		lost: [],
	});
});

it("estimates the best of three that reach a level", () => {
	const [a, b] = FOREIGNERS;
	expect(seriesToReach(a, b, 70, 70)).toBe(0);
	const series = seriesToReach(a, b, NEW_PAIR, 60);
	const maps = idiv(series * 5, 2);
	expect(grown(FOREIGNERS, NEW_PAIR, maps)).toBeGreaterThanOrEqual(60);
	expect(grown(FOREIGNERS, NEW_PAIR, maps - 3)).toBeLessThan(60);
});
