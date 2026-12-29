import {
	careerSoloq,
	PLAYER_ATTRIBUTES,
	playerId,
} from "@rift-legends/contracts";
import { expect, test } from "vitest";
import { decidePlayerOffer } from "../market/decision";
import { careerCore } from "./career.fixtures";
import {
	careerOf,
	change,
	type MarketGame,
	marketCareer,
	marketOf,
} from "./market.fixtures";
import { offerFrom, playerIn, situationOf } from "./market-people";
import { setLevels } from "./market-players.fixtures";
import { playerRow, quoteOf } from "./market-views.fixtures";
import { developSquads } from "./player-years";
import { reopened, staffMarket } from "./staff-market.fixtures";

const player = playerId.parse("shoal-sub");
const release = { type: "contract.released", team: "shoal", player };

function inYear(game: MarketGame, year: number) {
	const { season } = marketOf(game);
	change(game, {
		season: { ...careerOf(game).season, season: { ...season, year } },
	});
}

test("L1: a released import plays SoloQ in his last league and can sign", () => {
	const game = careerCore();
	game.send("career.create", { team: "T1", seed: 9 });
	const id = "Kiin";
	game.move(
		{ type: "market.transferred", player: id, from: "Gen.G", to: "G2 Esports" },
		{ ...release, player: id, team: "G2 Esports" },
	);
	const plays = (region: string) =>
		careerSoloq
			.parse(game.query("career.soloq", { region, week: 0 }))
			.entries.some((entry) => "player" in entry && entry.player === id);
	expect(plays("EUW")).toBe(true);
	expect(plays("KR")).toBe(false);
	expect(
		quoteOf(game, {
			player: id,
			fee: 0,
			salary: 300_000,
			years: 2,
		}),
	).toMatchObject({ refusal: null, offer: { kind: "sign" } });
});

test("L2: every preseason counts until signing, even if released again at once", () => {
	const game = marketCareer({ free: true });
	for (let yearsFree = 0; yearsFree <= 5; yearsFree++) {
		inYear(game, 2026 + yearsFree);
		expect(playerRow(game, player)).toMatchObject({
			freeAgent: { freeSince: 2026, yearsFree },
		});
	}
	game.move({ type: "market.transferred", player, to: "shoal" });
	expect(playerRow(game, player)).not.toHaveProperty("freeAgent");
	game.move(release);
	expect(playerRow(game, player)).toMatchObject({
		freeAgent: { freeSince: 2031, yearsFree: 0 },
	});
});

test("L3: a full season free costs team play and cannot improve any attribute", () => {
	const game = marketCareer({ free: true });
	const { career, season } = marketOf(game);
	const before = career.content.match.players.find((p) => p.id === player);
	if (!before) throw new Error("Missing substitute");
	const year = developSquads(career, { ...season, year: season.year + 1 });
	const after = year.development.get(player);
	if (!after) throw new Error("Missing development");
	for (const key of PLAYER_ATTRIBUTES)
		expect(after.attributes[key]).toBeLessThanOrEqual(before.attributes[key]);
	const loss =
		(before.attributes.teamwork - after.attributes.teamwork) * 100 -
		(after.remainders.teamwork ?? 0);
	expect(loss).toBeGreaterThan(0);
});

function situation(game: MarketGame) {
	const state = marketOf(game);
	const sub = playerIn(state, player);
	if (!sub) throw new Error("Missing substitute");
	return situationOf(state, sub, "forge", 0);
}

test("L4: one salary step per year, still subject to the league minimum", () => {
	const game = marketCareer({ free: true });
	const first = situation(game);
	for (let years = 1; years <= 5; years++) {
		inYear(game, 2026 + years);
		expect(situation(game).baseThreshold).toBe(first.baseThreshold - years);
	}
	const state = marketOf(game);
	const sub = playerIn(state, player);
	if (!sub) throw new Error("Missing substitute");
	const offer = offerFrom(state, sub, "forge", {
		id: "sign",
		salary: 300_000,
		years: 1,
	});
	expect(
		decidePlayerOffer(situation(game), {
			...offer,
			salary: offer.rules.minimumSalary - 1,
		}).answer,
	).toBe("league-rule");
});

test("L5: streaming starts at 12 legacy points and changes no demand", () => {
	const game = marketCareer({ free: true });
	const { content } = careerOf(game);
	const before = situation(game);
	for (const [level, activity] of [
		[98, "soloq"],
		[99, "streaming"],
	] as const) {
		const players = content.content.players.map((p) =>
			p.id === player ? { ...p, level } : p,
		);
		change(game, {
			content: { ...content, content: { ...content.content, players } },
		});
		expect(playerRow(game, player)).toMatchObject({ freeAgent: { activity } });
		expect(situation(game)).toEqual(before);
	}
});

test("L5: a free agent's current level still counts towards his career best", () => {
	const game = marketCareer({ free: true });
	setLevels(game, { [player]: 99 });
	expect(playerRow(game, player)).toMatchObject({
		freeAgent: { activity: "streaming" },
	});
});

test("L3: a substitute released after league play keeps that season's development", () => {
	const game = marketCareer();
	const next = () => {
		const { career, season } = marketOf(game);
		return developSquads(career, {
			...season,
			year: season.year + 1,
		}).development.get(player);
	};
	const played = next();
	game.move({ ...release, day: 160 });
	expect(next()).toEqual(played);
	inYear(game, 2027);
	const idle = next();
	game.move({ type: "market.transferred", player, to: "shoal" });
	expect(next()).not.toEqual(idle);
});

test("L2: reopening folds only player moves, even if he is also a coach", () => {
	const game = staffMarket();
	game.move({ ...release, day: 0 });
	const session = game.session();
	game.restore({ ...session, state: reopened(game) });
	inYear(game, 2028);
	expect(playerRow(game, player)).toMatchObject({
		freeAgent: { freeSince: 2026, yearsFree: 2 },
	});
});

test("L4: a mercenary also concedes exactly one salary step per year", () => {
	const game = marketCareer({ free: true, personality: "mercenary" });
	inYear(game, 2031);
	const state = marketOf(game);
	const sub = playerIn(state, player);
	if (!sub) throw new Error("Missing substitute");
	const offer = {
		...offerFrom(state, sub, "forge", { id: "sign", salary: 50_000, years: 1 }),
		teamLevel: 50,
		rivalLevel: null,
		sameRegion: false,
		speaksLanguage: false,
		titleContender: false,
		internationalContender: false,
	};
	const free = { ...situation(game), fairSalary: 200_000 };
	const ask = (baseThreshold: number) => {
		const answer = decidePlayerOffer({ ...free, baseThreshold }, offer);
		if (answer.answer !== "counter") throw new Error(answer.answer);
		return answer.ask;
	};
	expect(ask(0) - ask(free.baseThreshold)).toBe(50_000);
});
