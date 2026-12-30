import { checkSavedCareer, marketOutlook } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { afterGames, pairKey, seriesToRecover } from "../competition/chemistry";
import { closedSeriesMatch } from "../competition/season-records";
import { min } from "../math/int";
import { careerCore, reread } from "./career.fixtures";
import { marketCareer, marketContent, marketOf } from "./market.fixtures";
import { starterChange } from "./market-chemistry";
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

it("grows only the official starters of both clubs and replays the second series after reopening", () => {
	const game = start();
	const initial = game.season()?.season?.content.pairs;
	const { record } = simulate(game);
	const count = record.games.length;
	expect(chemistry(game)).toContainEqual({
		a: "forge-bot",
		b: "forge-support",
		value: 60 + 3 * count,
	});
	expect(chemistry(game)).toContainEqual({
		a: "forge-top",
		b: "forge-jungle",
		value: min(75, 70 + 4 * count),
	});
	const other = record.teams.find((team) => team !== "forge") ?? "";
	expect(
		chemistry(game, other).some(
			({ a, b, value }) => value > (initial?.get(pairKey(a, b)) ?? 0),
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
	expect(chemistry(game)).toContainEqual({
		a: "forge-bot",
		b: "forge-support",
		value: min(75, 60 + 3 * (count + replay.games.length)),
	});
});

it("does not award maps retrospectively when a pre-growth career reopens", () => {
	const game = start();
	const before = chemistry(game);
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
	expect(chemistry(game)).toEqual(before);
	simulate(game);
	expect(chemistry(game)).not.toEqual(before);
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

it("starts at zero, counts the second passport and keeps the pair after a separation", () => {
	const { content, match, version } = marketContent()();
	const players = content.players.map((p) =>
		p.id === "shoal-top" ? { ...p, secondNationality: "GB" } : p,
	);
	const game = careerCore({
		fictional: () => ({ content: { ...content, players }, match, version }),
	});
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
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
	expect(pair()?.value).toBe(0);
	const { record } = simulate(game);
	expect(pair()?.value).toBe(4 * record.games.length);
	game.move(...swap.map((move) => ({ ...move, from: move.to, to: move.from })));
	expect(pair()).toBeUndefined();
	game.move(...swap);
	expect(pair()?.value).toBe(4 * record.games.length);
});

it("never falls or passes the cap, regardless of pair order", async () => {
	await fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 75 }),
			fc.integer({ min: 1, max: 1000 }),
			fc.boolean(),
			(value, games, shared) => {
				const a = { id: "a", nationality: "ES", secondNationality: "FR" };
				const b = {
					id: "b",
					nationality: "KR",
					secondNationality: shared ? "FR" : "JP",
				};
				const next = afterGames(a, b, value, games);
				expect(next).toBeGreaterThanOrEqual(value);
				expect(next).toBeLessThanOrEqual(75);
				expect(next).toBe(afterGames(b, a, value, games));
				expect(next).toBe(min(75, value + games * (shared ? 4 : 3)));
				expect(pairKey(a.id, b.id)).toBe(pairKey(b.id, a.id));
			},
		),
	);
});

it("previews promoting a substitute without selling the starter", () => {
	const state = marketOf(marketCareer());
	const [sub] = squadsOf(state).sparesOf("forge");
	expect(starterChange(state, "top", sub)).toMatchObject({
		outgoing: "forge-top",
		incoming: "forge-sub",
		lost: [{ partner: "forge-jungle", value: 70, series: 7 }],
		recovered: [],
	});
});

it("opens a legacy save with missing data without inventing a zero", () => {
	const original = marketContent()();
	const teams = original.match.teams.map((team) =>
		team.id === "forge" ? { ...team, chemistry: [] } : team,
	);
	const game = careerCore({
		fictional: () => ({
			...original,
			match: { ...original.match, teams },
		}),
	});
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
	expect(chemistry(game)).toEqual([]);
	const { record } = simulate(game);
	expect(chemistry(game)).toContainEqual({
		a: "forge-bot",
		b: "forge-support",
		value: 3 * record.games.length,
	});
	expect(
		game.query("season.matchView", { series: record.id, game: 1 }),
	).toMatchObject({ game: 1 });
});

it("distinguishes a new pair from a missing pair after transfers in an old save", () => {
	const game = marketCareer({ team: "shoal" });
	const moves = game.move({
		type: "market.transferred",
		player: "forge-top",
		from: "forge",
		to: "shoal",
	});
	const session = game.session();
	const { state, series } = saveCareer(session.state);
	const reopen = (json: string) => {
		const checked = checkSavedCareer(
			parseCareer({
				content: careerContent(session.state),
				state: json,
				series,
			}),
		);
		if (!checked) throw new Error("invalid save");
		game.restore({
			...session,
			state: readCareer(session.state.setup, checked, [], moves),
		});
		return chemistry(game, "shoal");
	};
	const current = chemistry(game, "shoal");
	expect(reopen(state)).toEqual(current);
	const legacy = JSON.parse(state);
	delete legacy.season.season.newPairs;
	expect(reopen(JSON.stringify(legacy))).toEqual(
		current.filter(({ value }) => value > 0),
	);
});

it("estimates only the gap the new pair can actually close", () => {
	const a = { nationality: "KR" };
	const b = { nationality: "ES" };
	expect(seriesToRecover(a, b, 85, 70)).toBe(1);
	expect(seriesToRecover(a, b, 70, 72)).toBe(0);
});
