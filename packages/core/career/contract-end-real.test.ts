import {
	type PlayerContract,
	type PlayerRequest,
	ROLES,
} from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { careerCore, reread } from "./career.fixtures";
import { endContracts } from "./contract-end";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketOf,
	onDay,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { askInPreseason, followRequests } from "./requests";

// Plan 17, R1 to R5 (#1618) with the packaged real content: 58 clubs in
// leagues whose windows open on different days, more than half of whose
// contracts end in the first season, and people who play and are staff.

const G2 = "G2 Esports";
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = careerCore();
	game.send("career.create", { team: G2, content: "real", seed: 7 });
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const isPlayer = (contract: object): contract is PlayerContract =>
	"player" in contract;
const players = () => careerOf(game).content.content.players;
/** The career as its preseason of 2027 finds it. */
function in2027() {
	const state = marketOf(game);
	return { ...state, day: -1, season: { ...state.season, year: 2027 } };
}

describe("a #1613 career played to 2027 without its contracts ending", () => {
	it("keeps every club able to play, and frees only the user's covered players", () => {
		const state = in2027();
		const ended = state.career.contracts
			.filter(isPlayer)
			.filter(({ untilSeason }) => untilSeason < 2027);
		expect(ended.length).toBeGreaterThan(200);
		const { career, facts } = endContracts(state, true);
		expect(facts).toHaveLength(ended.length);
		const signed = career.contracts.filter(isPlayer);
		expect(signed.every(({ untilSeason }) => untilSeason >= 2027)).toBe(true);
		for (const fact of facts)
			if (fact.type === "contract.expired") expect(fact.team).toBe(G2);
		const players =
			career.season.season?.content.roster?.players ??
			careerOf(game).content.content.players;
		const under = new Set<string>(signed.map(({ player }) => player));
		for (const { id } of state.season.graph.teams.values()) {
			const roles = new Set(
				players
					.filter((p) => p.team === id && under.has(p.id))
					.map((p) => p.role),
			);
			expect([id, roles.size]).toEqual([id, ROLES.length]);
		}
	});

	it("values each player at the age he has that year", () => {
		const endIn = (year: number) => {
			const state = in2027();
			const season = { ...state.season, year };
			return endContracts({ ...state, season }, true).career.contracts;
		};
		endIn(2027);
		const after = endIn(2032);
		// The same players in a list never seen before.
		const { content } = careerOf(game);
		const players = [...content.content.players];
		change(game, {
			content: { ...content, content: { ...content.content, players } },
		});
		expect(endIn(2032)).toEqual(after);
	});

	it("leaves alone whoever only has a contract as staff", () => {
		const staff = careerOf(game).contracts.filter((c) => !isPlayer(c));
		expect(staff).toContainEqual(expect.objectContaining({ staff: "Luuukz" }));
		const { career, facts } = endContracts(in2027(), true);
		expect(career.contracts.filter((c) => !isPlayer(c))).toEqual(staff);
		expect(facts).not.toContainEqual(
			expect.objectContaining({ player: "Luuukz" }),
		);
	});
});

describe("the requests of each league's own windows", () => {
	/** What is asked when the day goes from `from`, its windows seen, to `to`. */
	const between = (from: number, to: number) => {
		onDay(game, from);
		const askedWindow = seasonWindows(marketOf(game).season).filter(
			({ league, openDay }) => league === "LEC" && openDay <= from,
		).length;
		const { market } = careerOf(game);
		change(game, { market: { ...market, askedWindow: askedWindow - 1 } });
		const before = careerOf(game);
		onDay(game, to);
		return followRequests(before, careerOf(game));
	};
	const opensOf = (league: string) =>
		seasonWindows(marketOf(game).season)
			.filter((window) => window.league === league)
			.map(({ openDay }) => openDay)[1] as number;

	it("come the day the user's league opens, not another's", () => {
		const lec = opensOf("LEC");
		const lpl = opensOf("LPL");
		expect(lec).not.toBe(lpl);
		expect(between(lec - 1, lec).facts).toContainEqual(
			expect.objectContaining({
				type: "player.requested",
				kind: "renew",
				until: lec + 28,
			}),
		);
		expect(between(lpl - 1, lpl).facts).toEqual([]);
		expect(between(lec - 2, lec - 1).facts).toEqual([]);
		// The window that opened yesterday asks no more.
		expect(between(lec, lec + 1).facts).toEqual([]);
		// A day without series is skipped, and the opening with it is not.
		expect(between(lec - 1, lec + 2).facts).not.toEqual([]);
	});

	it("wait for the day to be played whole", () => {
		const lec = opensOf("LEC");
		onDay(game, lec - 1);
		const before = careerOf(game);
		onDay(game, lec);
		const whole = careerOf(game);
		const half = {
			...whole,
			season: { ...whole.season, dayLog: { day: lec } as never },
		};
		expect(followRequests(before, half).facts).toEqual([]);
		expect(followRequests(half, whole).facts).not.toEqual([]);
	});

	it("a refusal to leave comes back in the next window, and one to renew does not", () => {
		const lec = opensOf("LEC");
		const contract = careerOf(game)
			.contracts.filter(isPlayer)
			.find(
				({ player, untilSeason }) =>
					untilSeason === 2026 &&
					marketOf(game).season.content.content.players.some(
						({ id, team }) => id === (player as string) && team === G2,
					),
			);
		if (!contract) throw new Error("nobody ends in 2026");
		const id = contract.player;
		const ask = (kind: PlayerRequest["kind"], unsettled: boolean) => {
			game.restore(opened);
			const refused = { player: id, kind, window: 0, until: 27 };
			change(game, {
				market: {
					...careerOf(game).market,
					unsettled: unsettled ? [id] : [],
					requests: [{ ...refused, status: "refused" }],
				},
			});
			return between(lec - 1, lec).facts.filter(({ player }) => player === id);
		};
		expect(ask("leave", true)).toMatchObject([{ kind: "leave" }]);
		expect(ask("renew", false)).toEqual([]);
	});

	it("nobody on the staff only asks for anything as a player", () => {
		const team = players().find(({ id }) => id === "Luuukz")?.team;
		if (!team) throw new Error("Luuukz has no club");
		change(game, { team });
		const { season } = marketOf(game);
		const { facts } = askInPreseason(careerOf(game), season);
		expect(facts.length).toBeGreaterThan(0);
		expect(facts).not.toContainEqual(
			expect.objectContaining({ player: "Luuukz" }),
		);
	});

	it("nobody without a contract as a player asks, and all of it is saved", () => {
		const lec = opensOf("LEC");
		const { career, facts } = between(lec - 1, lec);
		for (const { player } of facts)
			expect(contractIn(game, player as string)).toBeDefined();
		change(game, { market: career.market });
		expect(reread(game.session().state).career?.market).toEqual(career.market);
	});
});
