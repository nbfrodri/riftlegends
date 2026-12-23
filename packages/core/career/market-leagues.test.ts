import type { PlayerContract } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { max } from "../math/int";
import { careerCore } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	type MarketGame,
	onDay,
} from "./market.fixtures";
import {
	type MarketState,
	offerFrom,
	playerIn,
	situationOf,
} from "./market-people";

// The market between leagues (plan 17, W2 and W3; #1617), with the packaged
// real content: the windows of its leagues close on different days, and some
// of its people play and are staff.

const G2 = "G2 Esports";
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = careerCore();
	game.send("career.create", { team: G2, content: "real", seed: 7 });
	opened = game.session();
});
beforeEach(() => game.restore(opened));

type Team = NonNullable<ReturnType<typeof seasonNow>>["graph"]["teams"];
const seasonNow = () => careerOf(game).season.season;
const season = () => {
	const now = seasonNow();
	if (!now) throw new Error("no season");
	return now;
};
const players = () => careerOf(game).content.content.players;
const teams = (): Team => season().graph.teams;
const clubsOf = (league: string) =>
	[...teams().values()]
		.filter(({ competition }) => competition === league)
		.map(({ id }) => id);

/** A starter of a club of `league`, other than the user's. */
function starterOf(league: string) {
	const clubs = clubsOf(league).filter((id) => id !== G2);
	const found = players().find(
		({ team, sub, id }) =>
			clubs.includes(team) && !sub && contractIn(game, id) !== undefined,
	);
	if (!found) throw new Error(`nobody plays in ${league}`);
	return found;
}
const terms = (player: string) => ({
	player,
	fee: 0,
	salary: 300_000,
	years: 3,
});
const closed = { ok: false, error: { code: "window-closed", params: {} } };

describe("whether both clubs can trade", () => {
	it("W2: needs the window of each one", () => {
		// The LPL's offseason ends on day 4 and the LEC's, on day 11.
		const player = terms(starterOf("LPL").id);
		onDay(game, 4);
		expect(game.attempt("market.offer", player)).toMatchObject({ ok: true });
		game.restore(opened);
		onDay(game, 5);
		expect(game.attempt("market.offer", player)).toEqual(closed);
		expect(
			game.attempt("market.offer", terms(starterOf("LEC").id)),
		).toMatchObject({ ok: true });
	});

	it("W3: neither with a club about to play an international", () => {
		const player = starterOf("LEC");
		const qualify = (team: string) =>
			change(game, {
				season: {
					...careerOf(game).season,
					season: {
						...season(),
						qualifications: new Map([
							[
								JSON.stringify(["first-stand", "LEC", 1]),
								{ type: "competition.qualified", team },
							],
						]),
					},
				},
			});
		// First Stand starts on day 70 and locks the rosters three days before.
		for (const team of [player.team, G2]) {
			game.restore(opened);
			qualify(team);
			onDay(game, 66);
			expect(game.attempt("market.offer", terms(player.id))).toMatchObject({
				ok: true,
			});
			game.restore(opened);
			qualify(team);
			onDay(game, 67);
			expect(game.attempt("market.offer", terms(player.id))).toEqual(closed);
		}
	});
});

it("P3: a club renews someone again only in its next window", () => {
	// Whoever earns the least: his club can pay what he asks for.
	const [id = ""] = players()
		.filter(({ team }) => team === G2)
		.map((player) => player.id as string)
		.sort(
			(a, b) =>
				(contractIn(game, a)?.salary ?? 0) - (contractIn(game, b)?.salary ?? 0),
		);
	const renew = (salary: number) =>
		game.attempt("market.offer", { ...terms(id), salary });
	const first = renew(300_000);
	const ask = first.ok && answersIn(first.facts as never).at(-1)?.ask;
	if (ask) expect(renew(ask)).toMatchObject({ ok: true });
	expect(contractIn(game, id)?.salary).toBe(ask || 300_000);
	expect(renew(300_000)).toMatchObject({
		error: { code: "negotiation-over" },
	});
	onDay(game, 63);
	expect(renew(300_000)).toMatchObject({ ok: true });
});

it("refuses to renew as a player who is under contract as staff", () => {
	const { team } = players().find(({ id }) => id === "Luuukz") ?? {};
	expect(careerOf(game).contracts).toContainEqual(
		expect.objectContaining({ staff: "Luuukz" }),
	);
	change(game, { team: team as string });
	expect(game.attempt("market.offer", terms("Luuukz"))).toEqual({
		ok: false,
		error: { code: "invalid-command", params: { path: "player" } },
	});
});

describe("what a player weighs", () => {
	const state = (): MarketState => ({
		career: careerOf(game),
		season: season(),
		day: -1,
	});
	const known = (id: string) => {
		const player = playerIn(state(), id as PlayerContract["player"]);
		if (!player) throw new Error(`no ${id}`);
		return player;
	};
	const offered = (id: string, buyer: string) =>
		offerFrom(state(), known(id), buyer, { id: "o", salary: 1, years: 1 });
	const situation = (id: string, buyer: string) =>
		situationOf(state(), known(id), buyer, 0);
	const first = (league: string) => clubsOf(league)[0] as string;

	it.each([
		{ from: "LEC", to: "LEC", residency: "local", sameRegion: true },
		{ from: "LPL", to: "LEC", residency: "import", sameRegion: false },
		{ from: "LCK", to: "LPL", residency: "import", sameRegion: false },
	])("home: $from to $to is $residency", ({ from, to, ...home }) => {
		expect(offered(starterOf(from).id, first(to))).toMatchObject(home);
	});

	it("home: a second division of the region makes him a resident", () => {
		const { id, team } = starterOf("CBLOL");
		const home = teams().get(team);
		if (!home) throw new Error(`no ${team}`);
		const { graph } = season();
		// No packaged club plays in one yet.
		const moved = { ...home, competition: "LRS" as typeof home.competition };
		change(game, {
			season: {
				...careerOf(game).season,
				season: {
					...season(),
					graph: { ...graph, teams: new Map([...teams(), [team, moved]]) },
				},
			},
		});
		expect(offered(id, first("LCS")).residency).toBe("resident");
	});

	it("minutes: the best other player of the position, or nobody", () => {
		const { id, role, team } = starterOf("LPL");
		const rivals = (club: string) =>
			players()
				.filter(
					(other) =>
						other.team === club && other.role === role && other.id !== id,
				)
				.map(({ level }) => level);
		expect(rivals(G2)).not.toEqual([]);
		expect(offered(id, G2).rivalLevel).toBe(rivals(G2).reduce(max));
		expect(situation(id, G2).current?.rivalLevel).toBe(
			rivals(team).length ? rivals(team).reduce(max) : null,
		);
		expect(
			players().some(
				(starter) =>
					!starter.sub &&
					situation(starter.id, G2).current?.rivalLevel === null,
			),
		).toBe(true);
	});

	it("ambition: who plays for an international is not who plays to survive", () => {
		const level = (club: string) =>
			offered(starterOf("LPL").id, club).teamLevel;
		const clubs = clubsOf("LCK").sort((a, b) => level(b) - level(a));
		const { id } = starterOf("LPL");
		expect(offered(id, clubs[0] as string)).toMatchObject({
			titleContender: true,
			internationalContender: true,
		});
		expect(offered(id, clubs.at(-1) as string)).toMatchObject({
			titleContender: false,
			internationalContender: false,
		});
	});

	it("loyalty: the seasons since he joined, or since the career started", () => {
		const { id } = starterOf("LEC");
		const { year } = season();
		expect(situation(id, G2).current?.yearsAtClub).toBe(0);
		change(game, {
			market: { ...careerOf(game).market, joined: { [id]: year - 2 } },
		});
		expect(situation(id, G2).current?.yearsAtClub).toBe(2);
	});

	it("money: the fair salary of the league he plays in, whoever offers", () => {
		const { id } = starterOf("LCP");
		const fair = situation(id, first("LCP")).fairSalary;
		expect(situation(id, first("LCK")).fairSalary).toBe(fair);
		const lck = starterOf("LCK").id;
		expect(situation(lck, first("LCP")).fairSalary).toBe(
			situation(lck, first("LCK")).fairSalary,
		);
	});
});
