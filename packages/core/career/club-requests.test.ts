import {
	type ManagerProfile,
	marketFacts,
	type PlayerRequest,
} from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hearBetweenSplits } from "./club-requests";
import {
	careerOf,
	change,
	contractIn,
	enrich,
	limitsOf,
	type MarketGame,
	marketCareer,
	marketOf,
	onDay,
	setLevels,
	sign,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { playerIn, situationOf } from "./market-people";

// Plan 52, K1 and K3 (#1763): what the players of the AI clubs ask for, by the
// rules of the user's (#1618), and how each club answers at once. Forge is the
// user's club.

type Id = PlayerRequest["player"];
const id = (player: string) => player as Id;
const OPENS = 4;

let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = marketCareer();
	onDay(game, OPENS);
	change(game, {
		contracts: careerOf(game).contracts.map((contract) => ({
			...contract,
			untilSeason: 2028,
		})),
	});
	enrich(game, "shoal");
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const managedBy = (profile: ManagerProfile, team = "shoal") =>
	change(game, {
		managers: careerOf(game).managers.map((manager) =>
			manager.team === team ? { ...manager, profile } : manager,
		),
	});

/** The players ask on `OPENS`, as a window of the league opens on `openDay`. */
function hear(openDay = OPENS) {
	const { career, season } = marketOf(game);
	const windows = seasonWindows(season).map((window) => ({
		...window,
		kind: "between-splits" as const,
		openDay,
	}));
	const round = { windows, day: OPENS, until: OPENS + 1 };
	const heard = hearBetweenSplits(career, season, round);
	change(game, heard.career);
	for (const fact of heard.facts)
		marketFacts.schema.parse({ ...fact, position: 0 });
	return heard.facts;
}

const market = () => careerOf(game).market;
const answersTo = (player: string) =>
	market()
		.requests.filter((request) => request.player === player)
		.map(({ kind, status }) => [kind, status]);
const unsettle = (...players: string[]) =>
	change(game, { market: { ...market(), unsettled: players.map(id) } });

describe("a player in the last season of his contract (K1, K3)", () => {
	const MID = "shoal-mid";
	const lastSeason = () => sign(game, MID, { untilSeason: 2026 });

	/** Worth keeping or not, by his level over the squad's. */
	const atLevel = (level: number) =>
		setLevels(game, (player) => (player === MID ? level : null));

	it("signs again at once if his club wants him, and it says why", () => {
		lastSeason();
		atLevel(95);
		const facts = hear();
		expect(facts).toEqual([
			expect.objectContaining({
				type: "contract.renewed",
				player: MID,
				team: "shoal",
				decision: { points: expect.objectContaining({ level: 13 }) },
			}),
		]);
		expect(contractIn(game, MID)?.untilSeason).toBeGreaterThan(2026);
		expect(answersTo(MID)).toEqual([["renew", "met"]]);
		expect(market().treatment[id(MID)]).toBe(1);
		// Its talks are over: nothing of them stays.
		expect(market().negotiations).toEqual([]);
	});

	it("signs for longer than he had, also with who likes short contracts", () => {
		managedBy("winNow");
		lastSeason();
		atLevel(95);
		hear();
		expect(contractIn(game, MID)?.untilSeason).toBe(2027);
	});

	it("is told no if his club does not, and minds it", () => {
		lastSeason();
		atLevel(60);
		expect(hear()).toEqual([]);
		expect(contractIn(game, MID)?.untilSeason).toBe(2026);
		expect(answersTo(MID)).toEqual([["renew", "refused"]]);
		const state = marketOf(game);
		const player = playerIn(state, id(MID));
		expect(
			player && situationOf(state, player, "shoal", 0).current?.requestsMet,
		).toBe(-1);
	});

	it("asks once a season", () => {
		lastSeason();
		atLevel(60);
		hear();
		hear();
		expect(answersTo(MID)).toEqual([["renew", "refused"]]);
		expect(market().treatment[id(MID)]).toBe(-1);
	});

	it("is not renewed past the club's limits", () => {
		lastSeason();
		atLevel(95);
		const room = limitsOf(game, "shoal").wages;
		sign(game, "shoal-bot", {
			salary: (contractIn(game, "shoal-bot")?.salary ?? 0) + room,
		});
		sign(game, MID, { salary: 20_000 });
		hear();
		expect(limitsOf(game, "shoal").wages).toBeGreaterThanOrEqual(0);
		expect(answersTo(MID)).toEqual([["renew", "refused"]]);
	});
});

describe("a player who wants to leave (K3)", () => {
	it("goes up for sale if he does not start", () => {
		unsettle("shoal-sub");
		expect(hear()).toEqual([
			{
				type: "market.listed",
				player: "shoal-sub",
				listed: true,
				decision: { points: { request: 20 } },
			},
		]);
		expect(market().listed).toEqual(["shoal-sub"]);
		expect(answersTo("shoal-sub")).toEqual([["leave", "met"]]);
	});

	it.each(["steady", "youth", "winNow", "saver"] as const)(
		"stays if he starts, and goes on unsettled (%s)",
		(profile) => {
			managedBy(profile);
			unsettle("shoal-mid");
			expect(hear()).toEqual([]);
			expect(market().listed).toEqual([]);
			expect(market().unsettled).toEqual(["shoal-mid"]);
			expect(answersTo("shoal-mid")).toEqual([["leave", "refused"]]);
		},
	);

	it("goes up for sale even if he starts with a Buyer, who tells it", () => {
		managedBy("buyer");
		unsettle("shoal-mid");
		expect(hear()).toMatchObject([
			{
				player: "shoal-mid",
				decision: {
					points: { request: 20, need: -30 },
					profile: { profile: "buyer", points: 15 },
				},
			},
		]);
		expect(market().listed).toEqual(["shoal-mid"]);
	});
});

it("leaves the user's players to the user, and the career as theirs", () => {
	unsettle("forge-mid", "shoal-sub");
	sign(game, "forge-bot", { untilSeason: 2026 });
	const { team, sacked } = careerOf(game);
	hear();
	expect(market().requests.map(({ player }) => player)).toEqual(["shoal-sub"]);
	expect(careerOf(game)).toMatchObject({ team, sacked });
});

it("asks in no league whose window opens another day", () => {
	unsettle("shoal-sub");
	expect(hear(OPENS - 1)).toEqual([]);
	expect(market().requests).toEqual([]);
});
