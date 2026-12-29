import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ceilDiv, idiv } from "../../math/int";
import type { MarketGame } from "../market.fixtures";
import type { MarketState } from "../market-people";
import { pursuerFor } from "../market-pursuit";
import { squadsOf } from "../market-squads";
import * as values from "../market-value";
import { type PlayerNeed, searchPlayers } from "./players";
import {
	edge,
	league,
	need,
	others,
	type Pool,
	poolIn,
	pools,
	SERIES,
	target,
} from "./search.fixtures";

const anyone = { ...need, minLevel: 0, maxAge: 99 };
const eyes = fc.integer({ min: 0, max: 100 });

let game: MarketGame;
let pool: Pool;
beforeEach(() => {
	game = league();
	vi.spyOn(values, "ageOf").mockImplementation(
		(_, { id }) => pool.players[id]?.age ?? 23,
	);
});
afterEach(() => vi.restoreAllMocks());

const plain: Pool["players"][string] = {
	level: 80,
	age: 23,
	buyout: 2_000_000,
	expires: false,
	listed: false,
	origin: "club",
	missed: 0,
	joined: false,
	free: false,
};

/** Everyone alike but for `facts`, those of the target. */
const alike = (
	facts: Partial<typeof plain>,
	club: Partial<Omit<Pool, "players">> = {},
): Pool => ({
	players: {
		...Object.fromEntries(others.map((id) => [id, plain])),
		[target]: { ...plain, ...facts },
	},
	vacancy: false,
	slotsTaken: false,
	squadFull: false,
	...club,
});

function searched(next: Pool, asked: PlayerNeed = anyone, eye = 100) {
	pool = next;
	return searchPlayers(poolIn(game, pool), asked, eye);
}

const reasonsWith = (facts: Partial<typeof plain>) =>
	searched(alike(facts)).candidates.find(({ player }) => player === target)
		?.reasons;

/** What each newcomer would cost, as an AI club reads it. */
function costsIn(state: MarketState) {
	const squads = squadsOf(state);
	const squad = squads.clubs.get("forge");
	if (!squad) throw new Error("no club");
	const pursuit = pursuerFor(state, squad, new Map());
	return (squads.byRole.get("top") ?? [])
		.filter(({ id }) => id in pool.players)
		.map((player) => {
			const { fee, salary } = pursuit(player, "weakness", 0);
			return { id: player.id, level: player.level, cost: fee + salary };
		});
}

/** How much less he costs than the middle one of the others of his level. */
function savingOf(id: string, costs: ReturnType<typeof costsIn>) {
	const own = costs.find((other) => other.id === id);
	const rest = costs
		.filter((other) => other.id !== id && other.level === own?.level)
		.map(({ cost }) => cost)
		.sort((a, b) => a - b);
	const middle = rest[idiv(rest.length - 1, 2)];
	if (!own || !middle || rest.length < 3) return 0;
	return idiv((middle - own.cost) * 100, middle);
}

/** Every true reason in favour of `id`, the most useful first. */
function truths(state: MarketState, id: string) {
	const facts = pool.players[id];
	if (!facts) throw new Error(`${id} is not in the pool`);
	const { level, age, origin, missed, joined, free } = facts;
	const expires = facts.expires && !free;
	const listed = facts.listed && !free;
	const { fee } = costly(state, id);
	const saving = savingOf(id, costsIn(state));
	return [
		...(pool.vacancy ? [{ kind: "vacancy", value: level }] : []),
		...(!pool.vacancy && level > 70
			? [{ kind: "upgrade", value: level - 70 }]
			: []),
		...(free ? [{ kind: "free", value: 0 }] : []),
		...(expires ? [{ kind: "expiring", value: 2026 }] : []),
		...(listed ? [{ kind: "listed", value: fee }] : []),
		...(saving >= 20 && !free ? [{ kind: "cheaper", value: saving }] : []),
		...(age < 22 ? [{ kind: "young", value: age }] : []),
		...(missed * 2 > SERIES && !joined && !free
			? [{ kind: "benched", value: ceilDiv(missed * 100, SERIES) }]
			: []),
		...(origin === "home" ? [{ kind: "home", value: expect.any(Number) }] : []),
	];
}

function costly(state: MarketState, id: string) {
	const squads = squadsOf(state);
	const squad = squads.clubs.get("forge");
	const player = squads.byRole.get("top")?.find((other) => other.id === id);
	if (!squad || !player) throw new Error(`no ${id}`);
	return pursuerFor(state, squad, new Map())(player, "weakness", 0);
}

describe("L5: the reasons of a candidate", () => {
	it("tells a benched player, with the share of the split he sat out", () => {
		expect(reasonsWith({ missed: 4 })).toContainEqual({
			kind: "benched",
			value: 67,
		});
		expect(reasonsWith({ missed: 3 })).toEqual([
			{ kind: "upgrade", value: 10 },
		]);
		// He was not there to be benched.
		expect(reasonsWith({ missed: 6, joined: true })).toHaveLength(1);
	});

	it("tells who would go back to his region, by what it weighs for him", () => {
		expect(reasonsWith({ origin: "home" })).toContainEqual({
			kind: "home",
			value: 4,
		});
		expect(reasonsWith({ origin: "abroad" })).toHaveLength(1);
	});

	it("tells how much less he costs than others of his level", () => {
		const cheap = reasonsWith({ buyout: 20_000 });
		expect(cheap).toEqual([
			{ kind: "upgrade", value: 10 },
			{ kind: "cheaper", value: expect.any(Number) },
		]);
		expect(cheap?.[1]?.value).toBeGreaterThanOrEqual(20);
		// Of three others, the middle one still costs more.
		const [other = ""] = others;
		const two = alike({ buyout: 20_000 });
		const players = Object.fromEntries(
			Object.entries(two.players).map(([id, facts], i) => [
				id,
				id === other
					? { ...facts, buyout: 20_000 as const }
					: { ...facts, level: id === target || i < 3 ? 80 : 79 },
			]),
		);
		const { candidates } = searched({ ...two, players });
		expect(
			candidates.find(({ player }) => player === target)?.reasons[1]?.kind,
		).toBe("cheaper");
		expect(reasonsWith({ buyout: 20_000, level: 81 })).toEqual([
			{ kind: "upgrade", value: 11 },
		]);
	});

	it("keeps the three most useful, whatever else is true", () => {
		const all = {
			age: 19,
			buyout: 20_000,
			expires: true,
			listed: true,
			origin: "home",
			missed: 6,
		} as const;
		const kinds = (facts: Partial<typeof plain>) =>
			reasonsWith(facts)?.map(({ kind }) => kind);
		expect(kinds(all)).toEqual(["upgrade", "expiring", "listed"]);
		const { expires: _, listed: __, ...rest } = all;
		expect(kinds(rest)).toEqual(["upgrade", "cheaper", "young"]);
		expect(kinds({ missed: 6, origin: "home" })).toEqual([
			"upgrade",
			"benched",
			"home",
		]);
	});

	it("never invents one, nor leaves out a better one", async () => {
		await fc.assert(
			fc.property(pools, eyes, (next, eye) => {
				const { candidates } = searched(next, anyone, eye);
				const state = poolIn(game, next);
				for (const { player, reasons } of candidates) {
					expect(reasons.length).toBeGreaterThan(0);
					expect(reasons).toEqual(truths(state, player).slice(0, 3));
				}
			}),
		);
	});
});

const requests = fc.record({
	minLevel: fc.integer({ min: 79, max: 82 }),
	maxAge: fc.integer({ min: 17, max: 27 }),
	transfers: fc.constantFrom(0, 20_000, 50_000, 5_000_000),
	wages: fc.constantFrom(0, 20_000_000),
});

it("L1: whoever is listed fits what was asked, the squad and the import slots", async () => {
	await fc.assert(
		fc.property(pools, requests, (next, request) => {
			const { candidates } = searched(next, { ...need, ...request });
			for (const { player, fee, salary } of candidates) {
				const facts = next.players[player];
				if (!facts) throw new Error(`${player} is not in the pool`);
				expect(facts.level).toBeGreaterThanOrEqual(request.minLevel);
				expect(facts.age).toBeLessThanOrEqual(request.maxAge);
				expect(fee).toBeLessThanOrEqual(request.transfers);
				expect(salary).toBeLessThanOrEqual(request.wages);
				expect(next.squadFull).toBe(false);
				if (next.vacancy && next.slotsTaken)
					expect(facts.origin).not.toBe("abroad");
			}
		}),
	);
});

it("L2: nothing hidden changes the reasons or the limit", async () => {
	const { valueIn } = values;
	function report(
		next: Pool,
		request: Partial<PlayerNeed>,
		eye: number,
		hidden: { seed: number; treatment: number; high: boolean },
	) {
		pool = next;
		const known = poolIn(game, next);
		const { career, season } = known;
		const treatment = Object.fromEntries(
			[target, ...others].map((id) => [id, hidden.treatment]),
		);
		const state = {
			...known,
			career: { ...career, market: { ...career.market, treatment } },
			season: { ...season, seed: hidden.seed },
		};
		vi.spyOn(values, "valueIn").mockImplementation((_, { id }) =>
			edge(state, id, hidden.high),
		);
		return searchPlayers(state, { ...need, ...request }, eye);
	}
	await fc.assert(
		fc.property(
			pools,
			requests,
			eyes,
			fc.nat(9999),
			(next, request, eye, seed) => {
				const low = { seed, treatment: -3, high: false };
				const high = { seed: seed + 1, treatment: 3, high: true };
				expect(report(next, request, eye, low)).toEqual(
					report(next, request, eye, high),
				);
			},
		),
	);
	vi.mocked(values.valueIn).mockImplementation(valueIn);
});

describe("L6: the limit that fails", () => {
	it("is the squad when nobody else fits in it", () => {
		expect(searched(alike({}, { squadFull: true }))).toMatchObject({
			candidates: [],
			limit: "squadFull",
		});
	});

	it("is the import slots when whoever fits would take one too many", () => {
		const club = { vacancy: true, slotsTaken: true };
		const asked = { ...anyone, minLevel: 81 };
		const found = searched(alike({ level: 81, origin: "abroad" }, club), asked);
		expect(found).toMatchObject({ candidates: [], limit: "importSlots" });
		const local = alike({ level: 81 }, club);
		expect(searched(local, asked).limit).toBeNull();
	});

	it("asks for no money for an import who would still need a slot", () => {
		const club = { vacancy: true, slotsTaken: true };
		const asked = { ...anyone, minLevel: 81, transfers: 0 };
		const next = alike({ level: 81, origin: "abroad" }, club);
		expect(searched(next, asked).limit).toHaveProperty("minLevel", 80);
	});

	it("is one whose change finds somebody, or nobody can be found", async () => {
		await fc.assert(
			fc.property(pools, requests, (next, request) => {
				const asked = { ...need, ...request };
				const { candidates, limit } = searched(next, asked);
				expect(limit === null).toBe(candidates.length > 0);
				expect(limit === "squadFull").toBe(next.squadFull);
				if (limit === null || limit === "squadFull") return;
				const state = poolIn(game, next);
				const found = (patch: Partial<PlayerNeed>, beyondSlots = false) =>
					searchPlayers({ ...state, beyondSlots }, { ...asked, ...patch }, 100)
						.candidates.length > 0;
				if (limit === "importSlots") expect(found({}, true)).toBe(true);
				else if (limit === "noMatch") expect(found(anyone)).toBe(false);
				else expect(found(limit)).toBe(true);
			}),
		);
	});
});
