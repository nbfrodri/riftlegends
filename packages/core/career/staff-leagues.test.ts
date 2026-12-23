import { beforeAll, beforeEach, expect, it } from "vitest";
import { careerCore } from "./career.fixtures";
import {
	answersIn,
	careerOf,
	change,
	type MarketGame,
	marketOf,
	onDay,
	teamOf,
} from "./market.fixtures";
import { inMarket } from "./market-commands";
import { playMarket } from "./market-rounds";
import { offerStaffFrom } from "./staff-market";
import { signStaff, staffContractIn, staffIn } from "./staff-market.fixtures";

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
	// The LPL's offseason ends on day 4 and the LEC's, on day 11.
	const chinese = coachIn("LPL");
	const european = coachIn("LEC");
	onDay(game, 4);
	expect(game.attempt("staff.offer", terms(chinese))).toMatchObject({
		ok: true,
	});
	onDay(game, 5);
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
	// The LEC closes on day 81; the LCS's market moves on the 84th.
	onDay(game, 82);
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
