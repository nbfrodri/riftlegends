import { type DirectorLimits, marketDirector } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { max, min } from "../math/int";
import {
	delegate,
	directorGame,
	instruct,
	offersIn,
	playMarketDay,
	setDirectorLevel,
} from "./director.fixtures";
import { careerOf, enrich, limitsOf, offerBy, spend } from "./market.fixtures";
import { negotiationsOf } from "./market-views.fixtures";
import type { ClubOffer } from "./negotiation";
import { need } from "./search/search.fixtures";
import { offerStaffFrom } from "./staff-market";
import { asClub, type StaffGame } from "./staff-market.fixtures";

// Whatever the instructions, the money and the level (plan 30, D1 and D2;
// #1621), the director keeps to them, and a better one never pays more.

type Target = { readonly [K in "player" | "staff"]?: string } & {
	readonly post?: object;
};
const BACKUP: Target = { player: "breakwater-sub" };
/** Without a club, as the player `shoal-sub`. */
const PSYCHOLOGIST: Target = { staff: "kit", post: { role: "psychologist" } };
const TARGETS: readonly Target[] = [
	BACKUP,
	{ player: "shoal-mid" },
	{ player: "forge-mid" },
	{ staff: "cy" },
	PSYCHOLOGIST,
	{ staff: "gus", post: { role: "assistantCoach" } },
];
const target = fc.constantFrom(...TARGETS);
const money = fc.integer({ min: 0, max: 3_000_000 });
const limits = fc.record(
	{
		maxSalary: money,
		maxFee: money,
		years: fc.integer({ min: 1, max: 3 }),
	},
	{ requiredKeys: [] },
) as fc.Arbitrary<DirectorLimits>;
const level = fc.integer({ min: 0, max: 100 });
/** What the board's wage cap leaves, if it leaves less than there is. */
const room = fc.option(fc.integer({ min: 0, max: 1_500_000 }), { nil: null });

let game: StaffGame;
let start: ReturnType<StaffGame["session"]>;
beforeAll(() => {
	game = directorGame();
	enrich(game, "forge", "breakwater");
	game.move({
		type: "contract.released",
		player: "shoal-sub",
		team: "shoal",
	});
	start = game.session();
});

interface Case {
	readonly target: Target;
	readonly limits: DirectorLimits;
	readonly level: number;
	readonly room: number | null;
}

/** The same career, with this director under these instructions. */
function negotiate(
	{ target, limits, level, room }: Case,
	compete: () => void = () => {},
) {
	game.restore(start);
	game.told.length = 0;
	setDirectorLevel(game, level);
	if (Object.keys(limits).length) instruct(game, limits);
	const { wages } = limitsOf(game, "forge");
	if (room !== null) spend(game, "forge", max(0, wages - room));
	const before = limitsOf(game, "forge");
	compete();
	const answer = delegate(game, target);
	const person = Object.values(target)[0] as string;
	const deal = careerOf(game).market.negotiations.find(
		(offer) => ("player" in offer ? offer.player : offer.staff) === person,
	);
	return { answer, before, deal };
}

it("D1: every round and every deal is within the instructions and the limits", async () => {
	const ends = new Set<string>();
	await fc.assert(
		fc.property(fc.record({ target, limits, level, room }), (input) => {
			const { answer, before, deal } = negotiate(input);
			const { maxSalary, maxFee, years } = input.limits;
			const offers = offersIn(game.told);
			if (!answer.ok) {
				expect(offers).toEqual([]);
				expect(deal).toBeUndefined();
				ends.add("refused");
				return;
			}
			expect(offers.length).toBeGreaterThan(0);
			for (const { salary, fee, years: length } of offers) {
				expect(salary).toBeLessThanOrEqual(maxSalary ?? Infinity);
				expect(fee).toBeLessThanOrEqual(maxFee ?? Infinity);
				expect(fee).toBeLessThanOrEqual(before.transfers);
				if (years !== undefined) expect(length).toBe(years);
			}
			const { transfers, wages, leagueWages } = limitsOf(game, "forge");
			expect(transfers).toBeGreaterThanOrEqual(0);
			expect(wages).toBeGreaterThanOrEqual(0);
			expect(leagueWages ?? 0).toBeGreaterThanOrEqual(0);
			ends.add(deal?.signed ? "signed" : (deal?.status ?? "none"));
		}),
		{ numRuns: 300 },
	);
	// The property says nothing if the talks always end the same way.
	expect([...ends]).toEqual(
		expect.arrayContaining(["refused", "signed", "open", "interested"]),
	);
});

/** What the user's club has with the person of `target` in the end. */
function signedIn(person: string) {
	const { market } = careerOf(game);
	const deal = market.negotiations.find(
		(offer) =>
			offer.from === "forge" &&
			("player" in offer ? offer.player : offer.staff) === person,
	);
	return deal?.signed ? { salary: deal.salary, fee: deal.fee } : null;
}

const FREE: readonly Target[] = [{ player: "shoal-sub" }, PSYCHOLOGIST];
const rival = fc.option(
	fc.record({
		// Around what each asks for, where a tenth more or less can decide.
		salary: fc.oneof(
			fc.integer({ min: 12_000, max: 24_000 }),
			fc.integer({ min: 60_000, max: 400_000 }),
		),
		years: fc.integer({ min: 1, max: 3 }),
	}),
	{ nil: null },
);

/** The same talks to the end, against what another club offers a free person. */
function compete({
	rival,
	...input
}: Case & { rival: { salary: number; years: number } | null }) {
	const person = Object.values(input.target)[0] as string;
	const { answer } = negotiate(input, () => {
		if (!rival || !FREE.includes(input.target)) return;
		const offer = { ...input.target, ...rival, from: "breakwater" };
		if (input.target.player) {
			const salary = max(rival.salary, 20_000);
			offerBy(game, { ...offer, salary, fee: 0 } as unknown as ClubOffer);
		} else asClub(game, offerStaffFrom, offer);
	});
	if (FREE.includes(input.target)) playMarketDay(game);
	return { ok: answer.ok, deal: signedIn(person) };
}

it("D2: with the rest equal, a better director never ends up worse", async () => {
	let cheaper = 0;
	const free = { signed: 0, lost: 0 };
	await fc.assert(
		fc.property(
			fc.record({
				target: fc.constantFrom(...TARGETS, ...FREE),
				limits,
				room,
				rival,
			}),
			level,
			level,
			(input, a, b) => {
				const worse = compete({ ...input, level: min(a, b) });
				const better = compete({ ...input, level: max(a, b) });
				// The level decides neither whether there is a deal.
				expect(better.ok).toBe(worse.ok);
				expect(better.deal === null).toBe(worse.deal === null);
				if (FREE.includes(input.target) && better.ok)
					free[better.deal ? "signed" : "lost"]++;
				if (!better.deal || !worse.deal) return;
				expect(better.deal.salary).toBeLessThanOrEqual(worse.deal.salary);
				expect(better.deal.fee).toBeLessThanOrEqual(worse.deal.fee);
				if (better.deal.salary < worse.deal.salary) cheaper++;
			},
		),
		{
			numRuns: 200,
			examples: [
				[{ target: BACKUP, limits: {}, room: null, rival: null }, 0, 100],
				// Without the tenth of any other director, this rival wins (#1621).
				[
					{
						target: PSYCHOLOGIST,
						limits: {},
						room: null,
						rival: { salary: 19_635, years: 3 },
					},
					0,
					100,
				],
			],
		},
	);
	expect(cheaper).toBeGreaterThan(10);
	expect(free.signed).toBeGreaterThan(0);
	expect(free.lost).toBeGreaterThan(0);
});

const step = fc.oneof(
	{
		weight: 5,
		arbitrary: fc.record({
			do: fc.constant("delegate" as const),
			target: fc.constantFrom(...TARGETS, ...FREE),
			own: fc.option(limits, { nil: undefined, freq: 2 }),
		}),
	},
	{
		weight: 4,
		arbitrary: fc.record({ do: fc.constant("instruct" as const), limits }),
	},
	{
		weight: 1,
		arbitrary: fc.record({
			do: fc.constantFrom(...(["leave", "back", "withdraw"] as const)),
		}),
	},
	{ weight: 1, arbitrary: fc.record({ do: fc.constant("play" as const) }) },
);

const isWith =
	(person: string) =>
	(offer: { readonly player?: unknown } | { readonly staff?: unknown }) =>
		("player" in offer ? offer.player : "staff" in offer && offer.staff) ===
		person;

/** What the views say that handing `target` over again would keep to. */
function shownFor(target: Target) {
	const [person = ""] = Object.values(target);
	const last = negotiationsOf(game).find(isWith(person as string))?.director;
	const general = marketDirector.parse(game.query("market.director", {}));
	return last?.own ? last.limits : general.limits;
}

/** Sends one step; a refusal changes nothing. */
function take(next: typeof step extends fc.Arbitrary<infer S> ? S : never) {
	switch (next.do) {
		case "delegate":
			return void delegate(game, {
				...next.target,
				...(next.own && { instructions: next.own }),
			});
		case "instruct":
			return void game.attempt("market.instruct", next.limits);
		case "leave":
			return void game.attempt("search.start", { person: "bo", need });
		case "back":
			return void game.attempt("search.cancel", { person: "bo" });
		case "withdraw": {
			const waits = careerOf(game).market.negotiations.find(
				({ status, from }) => status === "interested" && from === "forge",
			);
			if (waits) game.send("market.withdraw", { offerId: waits.offerId });
			return;
		}
		default:
			return playMarketDay(game);
	}
}

it("D1: nothing the director starts is signed outside its instructions of that day", async () => {
	let signed = 0;
	let withdrawn = 0;
	let owned = 0;
	await fc.assert(
		fc.property(fc.array(step, { minLength: 2, maxLength: 12 }), (steps) => {
			game.restore(start);
			game.told.length = 0;
			let before = new Set<string>();
			/** What each operation was told on its own, by offer. */
			const told = new Map<string, DirectorLimits>();
			for (const next of steps) {
				const since = game.told.length;
				const shown =
					next.do === "delegate" ? (next.own ?? shownFor(next.target)) : null;
				take(next);
				const { market, directorLimits = {} } = careerOf(game);
				if (next.do === "delegate" && offersIn(game.told.slice(since)).length) {
					for (const { director } of offersIn(game.told.slice(since)))
						expect(director).toMatchObject({ limits: shown });
					const [person = ""] = Object.values(next.target);
					const offer = market.negotiations.find(isWith(person as string));
					if (offer && next.own) told.set(offer.offerId, next.own);
				}
				const own = market.negotiations.filter(({ director }) => director);
				for (const offer of own) {
					const limits = told.get(offer.offerId) ?? directorLimits;
					const { maxSalary, maxFee, years } = limits;
					const isNew = offer.signed && !before.has(offer.offerId);
					// What waits can still be signed, so it has to fit too.
					if (!isNew && offer.status !== "interested") continue;
					if (isNew) signed++;
					if (isNew && told.has(offer.offerId)) owned++;
					expect(offer.salary).toBeLessThanOrEqual(maxSalary ?? Infinity);
					expect(offer.fee).toBeLessThanOrEqual(maxFee ?? Infinity);
					expect(offer.years).toBe(years ?? offer.years);
				}
				before = new Set(
					own.flatMap(({ offerId, signed }) => (signed ? [offerId] : [])),
				);
				// The talks that close leave their own instructions behind.
				for (const { offerId, status, asks } of own)
					if (status === "open" && !asks) told.delete(offerId);
				const { transfers, wages } = limitsOf(game, "forge");
				expect(min(transfers, wages)).toBeGreaterThanOrEqual(0);
			}
			withdrawn += game.told.filter(({ limit }) => limit).length;
		}),
		{ numRuns: 200 },
	);
	expect(signed).toBeGreaterThan(20);
	expect(owned).toBeGreaterThan(10);
	expect(withdrawn).toBeGreaterThan(5);
});
