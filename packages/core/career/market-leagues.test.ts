import { marketOutlook, type PlayerContract } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { clubYearsOf } from "../content/club-years";
import { staffMarketValue } from "../market/staff-value";
import { withSigningBuyout } from "../market/transfer";
import { max, min } from "../math/int";
import type { Emitted } from "../server/dispatcher";
import { careerCore } from "./career.fixtures";
import { REAL_YEARS_CAP } from "./club-years";
import {
	answersIn,
	careerOf,
	change,
	contractIn,
	enrich,
	limitsOf,
	type MarketGame,
	marketOf,
	offerBy,
	onDay,
	sign,
} from "./market.fixtures";
import { seasonWindows } from "./market-calendar";
import { marketMoves } from "./market-moves";
import { offerFrom, playerIn, situationOf } from "./market-people";
import { purseFor } from "./market-pursuit";
import { playMarket } from "./market-rounds";
import { openDay, shortlist } from "./market-shortlist";
import { squadsOf } from "./market-squads";
import {
	clubOverview,
	negotiationsOf,
	playersOf,
	quoteOf,
} from "./market-views.fixtures";
import { signStaff, staffContractIn } from "./staff-market.fixtures";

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
/** Whoever earns the least in `club`: any club can pay what he asks for. */
const cheapest = (club: string) => {
	const wage = (id: string) => contractIn(game, id)?.salary ?? 0;
	const [id = ""] = players()
		.filter(({ team }) => team === club)
		.map((player) => player.id as string)
		.filter((player) => wage(player) > 0)
		.sort((a, b) => wage(a) - wage(b));
	return id;
};
const terms = (player: string) => ({
	player,
	fee: 0,
	salary: 300_000,
	years: 3,
});
const closed = { ok: false, error: { code: "window-closed", params: {} } };

/** Another player of his position joins his club. */
function signsAnother({
	id,
	role,
	team,
}: {
	id: string;
	role: string;
	team: string;
}) {
	const other = players().find(
		(player) =>
			player.role === role &&
			player.id !== id &&
			player.team !== G2 &&
			player.team !== team &&
			!player.sub,
	);
	game.move({
		type: "market.transferred",
		player: other?.id,
		from: other?.team,
		to: team,
		fee: 0,
	});
}

/** `team` goes to First Stand, which starts on day 70 and locks from the 67th. */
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

describe("whether both clubs can trade", () => {
	it("W2: needs the window of each one", () => {
		// The LPL's offseason ends on day 10 and the LEC's, on day 13.
		const player = terms(starterOf("LPL").id);
		onDay(game, 10);
		expect(game.attempt("market.offer", player)).toMatchObject({ ok: true });
		game.restore(opened);
		onDay(game, 11);
		expect(game.attempt("market.offer", player)).toEqual(closed);
		expect(
			game.attempt("market.offer", terms(starterOf("LEC").id)),
		).toMatchObject({ ok: true });
	});

	it("W3: neither with a club about to play an international", () => {
		const player = starterOf("LEC");
		for (const team of [player.team, G2]) {
			game.restore(opened);
			qualify(team);
			// On the last day before the lock, only its spare players can go.
			signsAnother(player);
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

describe("whether a club can release one of its own (K4)", () => {
	const release = (player: string) =>
		game.attempt("contract.release", { player });
	const mine = () => {
		const bench = starterOf("LEC").id;
		game.move({
			type: "market.transferred",
			player: bench,
			from: starterOf("LEC").team,
			to: G2,
			fee: 0,
		});
		return bench;
	};

	it("not with its roster locked by an international", () => {
		const player = mine();
		qualify(G2);
		const start = game.session();
		onDay(game, 67);
		expect(release(player)).toEqual(closed);
		game.restore(start);
		onDay(game, 66);
		expect(release(player)).toMatchObject({ ok: true });
	});

	it("not someone under contract as staff, whom staff.release sacks", () => {
		const { team } = players().find(({ id }) => id === "Luuukz") ?? {};
		change(game, { team: team as string });
		expect(release("Luuukz")).toEqual({
			ok: false,
			error: { code: "invalid-command", params: { path: "player" } },
		});
	});
});

it("W3: no AI club offers for a player the user could no longer sell", () => {
	const buyer = starterOf("LEC");
	const { role, team } = buyer;
	const wanted = players().find((own) => own.team === G2 && own.role === role);
	enrich(game, team);
	sign(game, wanted?.id ?? "", { buyout: 200_000_000 });
	game.move({ type: "contract.released", player: buyer.id, team });
	onDay(game, 63);
	/** Whom it would go for in a round before the series of day 70. */
	const isWanted = () => {
		const state = marketOf(game);
		const windows = seasonWindows(state.season);
		const squad = squadsOf(state).clubs.get(team);
		const purse = purseFor(state, team, 0);
		if (!squad || !purse) throw new Error(`no ${team}`);
		const round = openDay(state, { windows, day: 63, until: 70 }, "vacancy");
		return shortlist(state, round, squad, { role, starter: null }, purse).some(
			({ player }) => player.id === wanted?.id,
		);
	};
	expect(isWanted()).toBe(true);
	const open = game.session();
	for (const locked of [G2, team]) {
		game.restore(open);
		qualify(locked);
		expect([locked, isWanted()]).toEqual([locked, false]);
	}
});

it("W5: a club about to be locked signs on a day without a round", () => {
	const { id, team } = starterOf("LEC");
	enrich(game, team);
	qualify(team);
	// After the round of day 63; the next one is on the 70th.
	onDay(game, 64);
	game.move({ type: "contract.released", player: id, team });
	const { facts } = playMarket(careerOf(game), 70);
	expect(facts).toContainEqual(
		expect.objectContaining({ type: "market.transferred", to: team, day: 66 }),
	);
});

describe("the market's views of the whole content (#1881)", () => {
	it("Q3: names the international that locks the user's roster", () => {
		qualify(G2);
		onDay(game, 66);
		expect(clubOverview(game).lockedBy).toBeNull();
		onDay(game, 67);
		expect(clubOverview(game)).toMatchObject({
			window: { status: "open" },
			lockedBy: "first-stand",
		});
	});

	it("Q3: counts the imports among the starters, not in the bench", () => {
		const starters = () => clubOverview(game).imports.starters;
		const { role } = starterOf("LPL");
		const arrives = (sub: boolean) => {
			const { id, team } =
				players().find(
					(player) =>
						clubsOf("LPL").includes(player.team) &&
						player.role === (sub ? player.role : role) &&
						(player.sub ?? false) === sub,
				) ?? {};
			if (!id) throw new Error("nobody to sign");
			const move = { type: "market.transferred", player: id, from: team };
			game.move({ ...move, to: G2, fee: 0 });
		};
		expect(starters()).toBe(0);
		arrives(true);
		expect(starters()).toBe(0);
		const holder = players().find(
			(own) => own.team === G2 && own.role === role && !own.sub,
		);
		game.move({ type: "contract.released", player: holder?.id, team: G2 });
		arrives(false);
		expect(starters()).toBe(1);
		expect(clubOverview(game).imports.max).toBe(2);
	});

	it("F1: only whoever starts for the user takes one of its import slots", () => {
		const takesSlot = (player: string) =>
			marketOutlook.parse(game.query("market.outlook", { player })).importSlot;
		const { role, id, team } =
			players().find(
				(player) => player.sub && clubsOf("LPL").includes(player.team),
			) ?? {};
		if (!id) throw new Error("nobody to sign");
		expect(takesSlot(id)).toBeNull();
		game.move({
			type: "market.transferred",
			player: id,
			from: team,
			to: G2,
			fee: 0,
		});
		expect(clubOverview(game).imports.starters).toBe(0);
		expect(takesSlot(id)).toBeNull();
		const holder = players().find(
			(own) => own.team === G2 && own.role === role && !own.sub,
		);
		game.move({ type: "contract.released", player: holder?.id, team: G2 });
		expect(clubOverview(game).imports.starters).toBe(1);
		expect(takesSlot(id)).toBe("takes");
	});

	it("shows an offer only while its window is the last to open", () => {
		const offer = { ...terms(starterOf("LEC").id), salary: 70_000 };
		game.send("market.offer", offer);
		expect(negotiationsOf(game)).toHaveLength(1);
		onDay(game, 62);
		expect(negotiationsOf(game)).toHaveLength(1);
		onDay(game, 63);
		expect(negotiationsOf(game)).toEqual([]);
	});

	it("Q4: values everyone, free agents by the league they came from", () => {
		expect(playersOf(game)).toHaveLength(players().length);
		const { id } = starterOf("LCP");
		const value = () =>
			playersOf(game).find(({ player }) => player === id)?.value;
		const signed = value();
		game.move({ type: "contract.released", player: id, team: "x" });
		expect(value()).toEqual(signed);
	});
});

/** What `player` would sign for with `from` now, or nothing if he would not. */
function wantedSalary(from: string, player: string) {
	const before = game.session();
	const offer = { ...terms(player), from } as Parameters<typeof offerBy>[1];
	const { answer, ask } = answersIn(offerBy(game, offer)).at(-1) ?? {};
	game.restore(before);
	return answer === "reject" ? undefined : (ask ?? offer.salary);
}
/** A club of the LPL and a player of the user's who wants to go there. */
function suitor() {
	for (const from of clubsOf("LPL"))
		for (const { id, team } of players()) {
			if (team !== G2 || !contractIn(game, id)) continue;
			const salary = wantedSalary(from, id);
			if (salary !== undefined) return { from, id, salary };
		}
	throw new Error("nobody wants to leave");
}
const offersFor = (from: string, player: string, salary: number, fee = 0) =>
	offerBy(game, { ...terms(player), from, salary, fee } as Parameters<
		typeof offerBy
	>[1]);
/** The market's days up to `day`, without playing the season. */
const marketUntil = (day: number) => {
	const { career, facts } = playMarket(careerOf(game), day);
	change(game, career);
	return facts;
};

/** What the facts of the market say of `player`; the AI clubs move too. */
const about = (player: string, facts: readonly Emitted[]) =>
	facts.filter(
		(fact) =>
			fact.player === player || `${fact.offerId ?? ""}`.endsWith(`-${player}`),
	);

describe("two leagues that close on different days", () => {
	const lcs = () => clubsOf("LCS")[0] as string;

	it("W2: the user cannot sell once the buyer's window is closed", () => {
		onDay(game, 10);
		const { from, id, salary } = suitor();
		offersFor(from, id, salary);
		const { offerId } = careerOf(game).market.negotiations[0] ?? {};
		onDay(game, 11);
		expect(game.attempt("market.answer", { offerId, answer: "sell" })).toEqual(
			closed,
		);
	});

	it("N2: he answers to a paid clause before either window closes", () => {
		// The LEC closes on day 83; the LPL's next market day is the 84th.
		onDay(game, 78);
		const { from, id, salary } = suitor();
		sign(game, id, { buyout: 1_000 });
		offersFor(from, id, salary, 1_000);
		const paid = game.session();
		// By then G2 could not replace him, so he stays if nobody else has come.
		expect(about(id, marketUntil(84))).toMatchObject([{ answer: "expired" }]);
		game.restore(paid);
		const him = players().find((player) => player.id === id);
		if (!him) throw new Error("nobody");
		signsAnother(him);
		expect(about(id, marketUntil(84))).toMatchObject([
			{ type: "market.offerAnswered", by: "player", answer: "accept" },
			{ type: "market.transferred", player: id, to: from, day: 83 },
			{ type: "finance.moved" },
			{ type: "finance.moved" },
		]);
	});

	it("W3: a free agent does not sign for a club locked since its offer", () => {
		const before = game.session();
		/** G2 offers, and whether he signs for it with other clubs after him. */
		const joins = (id: string, lock = false) => {
			game.restore(before);
			game.move({ type: "contract.released", player: id, team: "x" });
			onDay(game, 64);
			offersFor(G2, id, wantedSalary(G2, id) ?? 0);
			if (lock) qualify(G2);
			return about(id, marketUntil(71)).some(
				({ type, to }) => type === "market.transferred" && to === G2,
			);
		};
		const keen = players().find(
			({ id, team }) => team !== G2 && contractIn(game, id) && joins(id),
		);
		if (!keen) throw new Error("nobody joins G2");
		expect(joins(keen.id, true)).toBe(false);
	});

	it("P7: a free agent compares them all when the first is due", () => {
		const id = cheapest(starterOf("LEC").team);
		game.move({ type: "contract.released", player: id, team: "x" });
		// The LEC's market moves on day 83; the LCS's, not until the 84th.
		onDay(game, 79);
		const salary = wantedSalary(G2, id);
		offersFor(G2, id, salary ?? 0);
		offersFor(lcs(), id, 3 * (wantedSalary(lcs(), id) ?? 0));
		const facts = about(id, marketUntil(84));
		expect(facts).toMatchObject([
			{ by: "player", answer: "reject", components: expect.any(Array) },
			{ by: "player", answer: "accept" },
			{ type: "market.transferred", player: id, to: lcs() },
		]);
	});
});

it("P3: a club renews someone again only in its next window", () => {
	const id = cheapest(G2);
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
	const state = () => marketOf(game);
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

	it("loyalty: the seasons since he joined, or the real ones before the career", () => {
		const { id, team } = starterOf("LEC");
		const { year } = season();
		const since = clubYearsOf("real").find(
			(row) => row.id === id && row.team === team,
		)?.since;
		expect(situation(id, G2).current?.yearsAtClub).toBe(
			since === undefined ? 0 : min(year - since, REAL_YEARS_CAP),
		);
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
		// Once in another league, that one's.
		const there = game.session();
		game.move({
			type: "market.transferred",
			player: id,
			from: "x",
			to: first("LCK"),
			fee: 0,
		});
		expect(situation(id, first("LCP")).fairSalary).toBeGreaterThan(fair);
		game.restore(there);
		// Without a club, that of his home.
		game.move({ type: "contract.released", player: lck, team: "x" });
		expect(situation(lck, first("LCP")).fairSalary).toBe(
			situation(lck, first("LCK")).fairSalary,
		);
	});
});

describe("what the views say between two leagues (#1881)", () => {
	const LPL = () => clubsOf("LPL")[0] as string;
	const row = () => negotiationsOf(game)[0];

	it("Q3: has what the league's wage cap leaves, where there is one", () => {
		const [team = ""] = clubsOf("LCK");
		change(game, { team });
		const { leagueWages } = limitsOf(game, team);
		expect(leagueWages).toEqual(expect.any(Number));
		expect(clubOverview(game).limits.leagueWages).toBe(leagueWages);
	});

	it("Q6: quotes a player's clause at what he is worth in the user's league", () => {
		const offer = terms(starterOf("LCP").id);
		const { min = 0, max: most = 0 } = quoteOf(game, offer).offer?.buyout ?? {};
		const [made] = game.send("market.offer", offer);
		expect(min).toBeLessThan(Number(made?.buyout));
		expect(most).toBeGreaterThan(Number(made?.buyout));
	});

	it("Q6: and that of the staff", () => {
		const { staff = [] } = season().content.match;
		const member = staff.find(
			({ team, id, knownRole }) =>
				clubsOf("LCP").includes(team) &&
				knownRole.role === "headCoach" &&
				staffContractIn(game, id),
		);
		if (!member) throw new Error("no coach");
		signStaff(game, member.id, { buyout: 1_000 });
		const post = { role: "headCoach" };
		const offer = { staff: member.id, post, salary: 1, years: 1 };
		const { min = 0, max: most = 0 } = quoteOf(game, offer).offer?.buyout ?? {};
		const [made] = game.send("staff.offer", offer);
		const { value } = staffMarketValue({
			member,
			position: "headCoach",
			league: "LEC",
			titles: { league: 0, international: 0 },
		});
		const signed = { ...offer, untilSeason: 2026, estimated: [] };
		const { buyout } = withSigningBuyout(signed as never, 2026, value);
		expect(made?.buyout).toBe(buyout);
		expect(min).toBeLessThan(buyout);
		expect(most).toBeGreaterThan(buyout);
	});

	it("V1: tells the moves of each league since its own window opened", () => {
		onDay(game, 80);
		const { state } = game.session();
		const moved = (rows: Parameters<typeof marketMoves>[1]) =>
			marketMoves(state, rows);
		const leagues = [...(moved([])?.leagues ?? [])].sort(
			(a, b) => a.since - b.since,
		);
		const [first, last] = [leagues[0], leagues.at(-1)];
		if (!first || !last) throw new Error("no windows");
		expect(first.since).toBeLessThan(last.since);
		const rows = [first, last].map(({ league }, position) => ({
			type: "market.transferred",
			position,
			day: first.since,
			player: starterOf(league).id,
			from: starterOf(league).team,
			to: null,
			fee: 0,
		}));
		expect(moved(rows)?.moves.map(({ player }) => player)).toEqual([
			starterOf(first.league).id,
		]);
	});

	it("an offer goes on only while the seller's window is open too", () => {
		game.send("market.offer", terms(starterOf("LPL").id));
		onDay(game, 10);
		expect(row()).toMatchObject({ status: "your-turn", asks: { by: "club" } });
		onDay(game, 11);
		expect(clubOverview(game).window.status).toBe("open");
		expect(row()?.status).toBe("closed");
	});

	it("the user answers before the first of both windows closes", () => {
		// The LPL's closes on day 10; in spring, the LEC's is first, on day 83.
		for (const [day, closes] of [
			[0, 10],
			[78, 83],
		] as const) {
			game.restore(opened);
			onDay(game, day);
			const { from, id, salary } = suitor();
			offersFor(from, id, salary);
			expect(row()).toMatchObject({ status: "your-turn", day: closes });
		}
	});

	it("P7: a free agent answers when the first of their offers is due", () => {
		const id = cheapest(starterOf("LEC").team);
		game.move({ type: "contract.released", player: id, team: "x" });
		// The next round is on day 13; the LPL's market closes before, on day 10.
		onDay(game, 7);
		offersFor(G2, id, wantedSalary(G2, id) ?? 0);
		expect(row()).toMatchObject({ from: G2, status: "waiting" });
		expect(row()?.day).toBe(13);
		offersFor(LPL(), id, wantedSalary(LPL(), id) ?? 0);
		expect(negotiationsOf(game)).toMatchObject([{ from: G2, day: 10 }]);
	});
});
