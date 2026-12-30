import type { StaffContract } from "@rift-legends/contracts";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { leagueFinances } from "../content/league-finances";
import { careerCore } from "./career.fixtures";
import { clubContracts } from "./contracts";
import {
	answersIn,
	careerOf,
	change,
	type MarketGame,
	marketOf,
	onDay,
	teamOf,
} from "./market.fixtures";
import { isMarketDay, seasonWindows } from "./market-calendar";
import { inMarket } from "./market-commands";
import { playMarket } from "./market-rounds";
import { offerStaffFrom } from "./staff-market";
import { signStaff, staffContractIn, staffIn } from "./staff-market.fixtures";
import { staffIn as staffPersonIn, weigh } from "./staff-people";

// The staff market between leagues (plan 29, hiring, F1 and F2; #1941), with
// the packaged real content: its leagues close on different days, and some of
// its people play and are staff.

const G2 = "G2 Esports";
const CHEAP = 1_000;
const HEAD = { role: "headCoach" } as const;
let game: MarketGame;
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game = careerCore();
	game.send("career.create", { team: G2, content: "real", seed: 7 });
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const closed = { ok: false, error: { code: "window-closed", params: {} } };
const clubOf = (league: string) => {
	const clubs = [...marketOf(game).season.graph.teams.values()];
	const own = clubs.filter(
		({ id, competition }) =>
			id !== G2 && competition === league && coachOf(id) !== undefined,
	);
	if (!own[0]) throw new Error(`no staff in ${league}`);
	return own[0].id;
};
const coachOf = (team: string) =>
	marketOf(game).season.content.match.staff?.find(
		(member) =>
			member.team === team &&
			member.knownRole.role === "headCoach" &&
			staffContractIn(game, member.id)?.buyout !== undefined,
	)?.id;
/** The head coach of a club of `league`, for next to nothing. */
function coachIn(league: string) {
	const id = coachOf(clubOf(league));
	if (!id) throw new Error("no coach");
	signStaff(game, id, { buyout: CHEAP });
	return id;
}
const terms = (staff: string) => ({ staff, post: HEAD, salary: 1, years: 3 });

/** `team` goes to First Stand, which locks its roster from day 67. */
function qualify(team: string) {
	const { season } = marketOf(game);
	change(game, {
		season: {
			...careerOf(game).season,
			season: {
				...season,
				qualifications: new Map([
					[
						JSON.stringify(["first-stand", "LEC", 1]),
						{ type: "competition.qualified", team },
					],
				]),
			},
		},
	});
}

it("F2: a buyout needs the window of both clubs", () => {
	// The LPL's offseason ends on day 10 and the LEC's, on day 13.
	const chinese = coachIn("LPL");
	const european = coachIn("LEC");
	onDay(game, 10);
	expect(game.attempt("staff.offer", terms(chinese))).toMatchObject({
		ok: true,
	});
	onDay(game, 11);
	expect(game.attempt("staff.offer", terms(chinese))).toEqual(closed);
	expect(game.attempt("staff.offer", terms(european))).toMatchObject({
		ok: true,
	});
});

it("F1: a club in an international signs free staff, but pays no buyout", () => {
	const taken = coachIn("LEC");
	const free = coachIn("LCK");
	game.move({ type: "contract.released", staff: free, team: "x" });
	qualify(G2);
	onDay(game, 67);
	expect(game.attempt("staff.offer", terms(taken))).toEqual(closed);
	expect(game.attempt("staff.offer", terms(free))).toMatchObject({ ok: true });
});

/** An offer of `from` at `raise` times what they ask it for. */
function offerFor(from: string, staff: string, raise = 1) {
	const send = (salary: number) => {
		const session = game.session();
		const done = inMarket(offerStaffFrom)(session.state, {
			...terms(staff),
			from,
			salary,
		} as never);
		if (!done.ok) throw new Error(JSON.stringify(done.error));
		game.restore({ ...session, state: done.state });
		return answersIn(
			done.facts.map((fact, position) => ({ ...fact, position })),
		);
	};
	const ask = send(1).at(-1)?.ask ?? 0;
	return send(raise * ask).at(-1)?.answer;
}

it("F1: with their windows closed on different days, everybody's offer waits for the open one", () => {
	const free = coachIn("LCK");
	game.move({ type: "contract.released", staff: free, team: "x" });
	// The LEC closes on day 83; the LCS's market moves on the 84th.
	onDay(game, 84);
	const before = game.session();
	expect(offerFor(G2, free)).toBe("accept");
	expect(staffIn(game, free)).toBe(G2);
	game.restore(before);
	const lcs = clubOf("LCS");
	expect(offerFor(lcs, free, 2)).toBe("interested");
	expect(offerFor(G2, free)).toBe("interested");
	const { career, facts } = playMarket(careerOf(game), 85);
	expect(
		facts.filter(({ type }) => type === "market.offerAnswered"),
	).toMatchObject([
		{ by: "staff", answer: "reject", components: expect.any(Array) },
		{ by: "staff", answer: "accept" },
	]);
	change(game, career);
	expect(staffIn(game, free)).toBe(lcs);
});

it("one deal per window of the club that makes it", () => {
	const own = coachOf(G2);
	if (!own) throw new Error("no coach");
	const { post: _, ...renewal } = terms(own);
	const renew = (salary: number) =>
		game.attempt("staff.offer", { ...renewal, salary });
	const first = renew(1);
	const ask = first.ok ? answersIn(first.facts as never).at(-1)?.ask : 0;
	expect(renew(ask ?? 0)).toMatchObject({ ok: true });
	expect(staffContractIn(game, own)?.salary).toBe(ask);
	onDay(game, 62);
	expect(renew(1)).toMatchObject({ error: { code: "negotiation-over" } });
	onDay(game, 63);
	expect(renew(1)).toMatchObject({ ok: true });
});

it.each(["Luuukz", "SofM"])(
	"takes %s, who also plays, out of the squad they leave",
	(id) => {
		const club = staffIn(game, id);
		expect(club).toBeDefined();
		expect(teamOf(game, id)).toBe(club);
		signStaff(game, id, { buyout: CHEAP });
		expect(offerFor(G2, id)).toBe("accept");
		expect(staffIn(game, id)).toBe(G2);
		expect(teamOf(game, id)).toBeNull();
	},
);

/** What `from` offers `staff` for a wage and three years, weighed. */
function weighed(from: string, staff: string, salary = 1) {
	const state = marketOf(game);
	const member = staffPersonIn(state, staff as StaffContract["staff"]);
	if (!member) throw new Error(`no ${staff}`);
	return weigh(state, member, {
		...terms(staff),
		salary,
		from,
		window: 0,
	} as never);
}
const moneyIn = (answer: ReturnType<typeof weighed>) =>
	"components" in answer
		? answer.components.find(({ factor }) => factor === "money")?.points
		: undefined;

it("their usual wage is their club's league's, or the offering one's when free", () => {
	const id = coachIn("LCP");
	const [lcp, lck] = [clubOf("LCP"), clubOf("LCK")];
	const salary = 60_000;
	expect(moneyIn(weighed(lck, id, salary))).toBe(
		moneyIn(weighed(lcp, id, salary)),
	);
	game.move({ type: "contract.released", staff: id, team: lcp });
	expect(moneyIn(weighed(lck, id, salary))).toBeLessThan(
		moneyIn(weighed(lcp, id, salary)) ?? 0,
	);
});

it("nobody asks for more than the league's cap leaves the club", () => {
	const id = coachIn("LEC");
	const lck = clubOf("LCK");
	expect(weighed(lck, id).answer).toBe("counter");
	const { salaryCap = 0 } = leagueFinances("LCK");
	const [star] = clubContracts(careerOf(game), lck);
	const others = clubContracts(careerOf(game), lck)
		.filter((contract) => contract !== star)
		.reduce((sum, { salary }) => sum + salary, 0);
	change(game, {
		contracts: careerOf(game).contracts.map((contract) =>
			contract === star
				? { ...contract, salary: salaryCap - others - 10 }
				: contract,
		),
	});
	expect(weighed(lck, id).answer).toBe("reject");
});

it("F1: they choose on the market days of the clubs that want them, not of others", () => {
	const free = coachIn("LCK");
	game.move({ type: "contract.released", staff: free, team: "x" });
	const windows = seasonWindows(marketOf(game).season);
	const between = windows.flatMap((own) =>
		windows
			.filter(({ league }) => league !== own.league)
			.flatMap(({ closeDay: day }) =>
				own.openDay < day &&
				day < own.closeDay &&
				!windows.some(
					(same) => same.league === own.league && isMarketDay(same, day),
				)
					? [{ own, day }]
					: [],
			),
	);
	const [found] = between.filter(({ day }) => day > 0);
	if (!found) throw new Error("the leagues always move together");
	const { own, day } = found;
	const club = clubOf(own.league);
	onDay(game, day);
	expect(offerFor(club, free)).toBe("interested");
	expect(playMarket(careerOf(game), day + 1).facts).toEqual([]);
	expect(playMarket(careerOf(game), own.closeDay + 1).facts).toContainEqual(
		expect.objectContaining({ type: "staff.signed", person: free, to: club }),
	);
});
