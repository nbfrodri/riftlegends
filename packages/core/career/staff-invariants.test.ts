import * as fc from "fast-check";
import { beforeAll, expect, it } from "vitest";
import { unspentOf } from "../finance/season-finances";
import { min } from "../math/int";
import type { Fact } from "./career.fixtures";
import { answersIn, careerOf, change, limitsOf } from "./market.fixtures";
import { offerStaffFrom } from "./staff-market";
import {
	asClub,
	CLUBS,
	closeWindows,
	PEOPLE,
	postsIn,
	reopened,
	type StaffGame,
	staffContractIn,
	staffIn,
	staffMarket,
	titleCoach,
} from "./staff-market.fixtures";
import { sackFrom } from "./staff-release";

// Whatever anyone sends to the staff's market (plan 29, hiring, Q3, L1 and E6;
// #1941), everybody has one club, one contract and one post at most, no money
// appears, titles name the coach the club has and the file tells the same.

const post = fc.constantFrom(
	{ role: "headCoach" },
	{ role: "assistantCoach" },
	{ role: "psychologist" },
	{ role: "positionalCoach", position: "mid" },
	...[0, 1, 2].map((slot) => ({ role: "analyst", slot })),
);
const person = fc.constantFrom(...PEOPLE);
const terms = {
	staff: person,
	post,
	salary: fc.oneof(
		fc.constantFrom(0, 200_000, 400_000),
		fc.integer({ min: 0, max: 600_000 }),
	),
	years: fc.constantFrom(1, 2, 3),
};
const step = fc.oneof(
	{
		weight: 4,
		arbitrary: fc.record({
			do: fc.constant("offer" as const),
			from: fc.constantFrom(...CLUBS),
			...terms,
		}),
	},
	{
		weight: 2,
		arbitrary: fc.record({
			do: fc.constant("sack" as const),
			staff: person,
		}),
	},
	{
		weight: 2,
		arbitrary: fc.record({
			do: fc.constant("assign" as const),
			post,
			person: fc.option(person),
			swap: fc.boolean(),
		}),
	},
	fc.record({
		do: fc.constant("leave" as const),
		team: fc.constantFrom(...CLUBS),
	}),
	fc.record({
		do: fc.constantFrom("play" as const, "close" as const),
	}),
);
type Step = typeof step extends fc.Arbitrary<infer S> ? S : never;

/** A step of another club, whose refusal the fixture throws. */
function others(run: () => Fact[]) {
	try {
		return run();
	} catch (error) {
		expect(error).not.toBeInstanceOf(RangeError);
		return null;
	}
}

function send(game: StaffGame, kind: string, payload: object) {
	const answer = game.attempt(kind, payload);
	return answer.ok ? (answer.facts as Fact[]) : null;
}

function run(game: StaffGame, next: Step): Fact[] | null {
	const { team: own } = careerOf(game);
	switch (next.do) {
		case "offer": {
			const { do: _, from, ...proposal } = next;
			const { post: wanted, ...rest } = proposal;
			const offer =
				staffIn(game, next.staff) === from ? rest : { ...rest, post: wanted };
			return from === own
				? send(game, "staff.offer", offer)
				: others(() => asClub(game, offerStaffFrom, { ...offer, from }));
		}
		case "sack": {
			const team = staffIn(game, next.staff);
			return !team || team === own
				? send(game, "staff.release", { staff: next.staff })
				: others(() => asClub(game, sackFrom, { team, staff: next.staff }));
		}
		case "assign": {
			const { do: _, ...assignment } = next;
			return send(game, "staff.assign", { ...assignment, team: own });
		}
		case "leave": {
			if (next.team === own) return null;
			const offerId = `offer-2026-0-${next.team}`;
			change(game, {
				offers: [{ offerId, team: next.team, expires: 40, kind: "preseason" }],
			});
			return send(game, "career.acceptOffer", { offerId });
		}
		case "close":
			closeWindows(game);
			return [];
		case "play":
			return send(game, "season.playDay", {
				day: game.query("season.overview", {}).day as number,
			});
	}
}

const holders = (game: StaffGame, team: string) => {
	const { analysts, positionalCoaches, ...single } = postsIn(game, team) as {
		analysts: string[];
		positionalCoaches: Record<string, string>;
	} & Record<string, string>;
	return [
		...analysts,
		...Object.values(positionalCoaches),
		...(Object.values(single) as unknown as string[]),
	];
};

let game: StaffGame;
let opened: ReturnType<StaffGame["session"]>;
let start: number;
const seen = new Set<string>();
beforeAll(() => {
	game = staffMarket();
	opened = game.session();
	start = game.told.length;
});

it.each([1941, 1942, 1943, 1944])(
	"keeps clubs, contracts, posts, money and titles in step (%i)",
	async (seed) => {
		const money = () => {
			const { finances } = careerOf(game);
			if (!finances) throw new Error("no finances");
			return CLUBS.map((team) => unspentOf(finances, team)).reduce(
				(sum, left) => sum + left,
				0,
			);
		};
		game.restore(opened);
		const opening = CLUBS.map((team) => limitsOf(game, team).wages);
		await fc.assert(
			fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), (steps) => {
				game.restore(opened);
				game.told.length = start;
				for (const next of steps) {
					const before = money();
					const facts = run(game, next);
					if (!facts) {
						expect(money()).toBe(before);
						continue;
					}
					for (const { answer } of answersIn(facts)) seen.add(String(answer));
					for (const { type } of facts) seen.add(type);
					const sacked = facts
						.filter(({ kind }) => kind === "release")
						.reduce((sum, { amount }) => sum + Number(amount), 0);
					expect(money()).toBe(before - sacked);
					for (const [i, team] of CLUBS.entries()) {
						const room = limitsOf(game, team);
						expect(room.transfers).toBeGreaterThanOrEqual(0);
						expect(room.wages).toBeGreaterThanOrEqual(min(0, opening[i] ?? 0));
						const posts = holders(game, team);
						expect(new Set(posts).size).toBe(posts.length);
						for (const id of posts) expect(staffIn(game, id)).toBe(team);
						expect([team, titleCoach(game, team)]).toEqual([
							team,
							postsIn(game, team).headCoach ?? null,
						]);
					}
					for (const id of PEOPLE)
						expect([id, staffContractIn(game, id) !== undefined]).toEqual([
							id,
							staffIn(game, id) !== null,
						]);
				}
				const live = careerOf(game);
				const { career } = reopened(game);
				for (const key of [
					"staffPositions",
					"tenures",
					"clubMoves",
					"contracts",
					"finances",
					"market",
				] as const)
					expect(career?.[key]).toEqual(live[key]);
			}),
			{ numRuns: 25, seed },
		);
	},
);

it("reaches every way of coming and going", () => {
	expect([...seen]).toEqual(
		expect.arrayContaining([
			"accept",
			"counter",
			"interested",
			"staff.signed",
			"staff.assigned",
			"staff.promoted",
			"contract.renewed",
			"contract.released",
			"career.offerAccepted",
		]),
	);
});
