import {
	DRAKES,
	type Drake,
	type MatchEvent,
	ROLES,
	type Side,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { roundHalfEven } from "../math/int";
import { createRng } from "../rng/streams";
import { stepWindow } from "./contests/conversion";
import { edge } from "./contests/edge";
import { objectiveBonuses } from "./contests/objectives";
import { ultHaste } from "./drakes";
import { levelIn } from "./experience";
import { matchSetup } from "./fixtures/setup";
import { hasteOf, itemsIn } from "./items";
import { gameSecond } from "./player-state";
import { upAt, weightsOf } from "./presence";
import type { Contest } from "./profile";
import { applyEvents, createMatch, type MatchState } from "./state";
import { ultCooldown, ultimatesIn, ultRank } from "./ultimates";

// The effects of each drake type and its soul (plan 35, #911) and dragon
// vengeance (#912): every type is worth the same in all and weighs in the
// contests its real effect helps; hextech's part is ultimate haste.

const start = createMatch(matchSetup());
const { drakes: rules } = start.context.rules;
const CONTESTS: readonly (readonly [
	Contest,
	"top" | "mid" | "bot" | undefined,
])[] = [
	["lane", "top"],
	["lane", "bot"],
	["jungle", undefined],
	["fight", undefined],
	["objective", undefined],
	["siege", undefined],
];

/** Experience of level 11 for each player: ultimates at rank 2. */
const LEVEL_11 = ROLES.map(() => 7300);

/** Minute 15 with these dragons taken by each side, every player at level 11. */
const holding = (blue: readonly Drake[], red: readonly Drake[] = []) =>
	({
		...start,
		minute: 15,
		blue: { ...start.blue, drakes: blue, xp: LEVEL_11 },
		red: { ...start.red, drakes: red, xp: LEVEL_11 },
	}) satisfies MatchState;

const causeOf = (
	state: MatchState,
	key: string,
	contest: Contest,
	lane?: "top" | "mid" | "bot",
) =>
	edge(state, contest, {}, lane).causes.find((c) => c.key === key)?.points ?? 0;

const sum = (drakes: readonly Drake[], contest: Contest) =>
	drakes.reduce((total, drake) => total + rules.dragon[drake][contest], 0);

const drake = fc.constantFrom(...DRAKES);
/** Up to three dragons a side, so neither has a soul. */
const noSoul = fc.array(drake, { maxLength: 3 });
/** Four dragons for one side, its soul, and up to three for the other. */
const withSoul = fc.array(drake, { minLength: 4, maxLength: 4 });
const contest = fc.constantFrom(...CONTESTS);

describe("O11 · each drake weighs in its own contests, once", () => {
	it("counts each dragon at its type's points in the contest, and nothing else", async () => {
		await fc.assert(
			fc.property(noSoul, noSoul, contest, (blue, red, [kind, lane]) => {
				const state = holding(blue, red);
				expect(causeOf(state, "dragons", kind, lane)).toBe(
					sum(blue, kind) - sum(red, kind),
				);
				expect(causeOf(state, "soul", kind, lane)).toBe(0);
			}),
		);
	});

	it("gives a cloud dragon nothing in a lane", () => {
		expect(rules.dragon.cloud.lane).toBe(0);
		expect(causeOf(holding(["cloud"]), "dragons", "lane", "top")).toBe(0);
		expect(causeOf(holding(["cloud"]), "dragons", "jungle")).toBe(
			rules.dragon.cloud.jungle,
		);
	});

	it("counts the soul at its type's points, the map's", () => {
		for (const map of DRAKES) {
			const soul: Drake[] = ["infernal", "ocean", map, map];
			for (const [kind, lane] of CONTESTS) {
				expect(causeOf(holding(soul), "soul", kind, lane)).toBe(
					rules.soul[map][kind],
				);
				expect(causeOf(holding([], soul), "soul", kind, lane)).toBe(
					0 - rules.soul[map][kind],
				);
			}
		}
	});

	it("keeps every type, haste included, and every soul at the same total", () => {
		const total = (points: Record<Contest, number>) =>
			points.lane +
			points.jungle +
			points.fight +
			points.objective +
			points.siege;
		const haste = rules.hextechHaste * total(rules.hasteWorth);
		const worth = (type: Drake) =>
			total(rules.dragon[type]) + (type === "hextech" ? haste : 0);
		for (const type of DRAKES) {
			expect(worth(type)).toBe(worth("infernal"));
			expect(total(rules.soul[type])).toBe(total(rules.soul.infernal));
		}
		expect(rules.hextechHaste).toBe(5);
	});
});

describe("O12 · a dragon more never costs its side, and sides mirror", () => {
	it("never lowers the chance of its side in any contest", async () => {
		await fc.assert(
			fc.property(
				noSoul,
				noSoul,
				drake,
				contest,
				(blue, red, more, [kind, lane]) => {
					const before = edge(holding(blue, red), kind, {}, lane).blue;
					const after = edge(
						holding([...blue, more], red),
						kind,
						{},
						lane,
					).blue;
					expect(after).toBeGreaterThanOrEqual(before);
				},
			),
		);
	});

	it("never lowers it with the fourth dragon and its soul against three", () => {
		const three: Drake[] = ["mountain", "cloud", "cloud"];
		for (const [kind, lane] of CONTESTS) {
			const before = edge(holding(three, three), kind, {}, lane).blue;
			const after = edge(
				holding([...three, "cloud"], three),
				kind,
				{},
				lane,
			).blue;
			expect(after).toBeGreaterThanOrEqual(before);
		}
	});

	it("turns the dragons and the soul round when the sides swap them", async () => {
		await fc.assert(
			fc.property(
				fc.oneof(noSoul, withSoul),
				noSoul,
				contest,
				(blue, red, [kind, lane]) => {
					for (const key of ["dragons", "soul"]) {
						expect(causeOf(holding(blue, red), key, kind, lane)).toBe(
							0 - causeOf(holding(red, blue), key, kind, lane),
						);
					}
					const soul = blue.length === 4 ? rules.soul[blue[3] as Drake] : null;
					expect(causeOf(holding(blue, red), "soul", kind, lane)).toBe(
						soul?.[kind] ?? 0,
					);
				},
			),
		);
	});
});

describe("O13 · the elder does not depend on the type", () => {
	it("gives the same elder buff whatever the soul", () => {
		const buffed = (map: Drake) => {
			const state = holding(["infernal", "ocean", map, map]);
			return {
				...state,
				blue: { ...state.blue, buffs: { ...state.blue.buffs, elder: 17 } },
			};
		};
		for (const [kind, lane] of CONTESTS) {
			const elder = new Set(
				DRAKES.map((map) => causeOf(buffed(map), "elder", kind, lane)),
			);
			expect(elder.size).toBe(1);
		}
	});
});

/** The second of minute 15 the contests of these tests are played at. */
const AT = gameSecond(15, 0);

/** `state` with every ultimate of `side`, cast with the haste it has now, back at `readyAt`. */
function cooling(state: MatchState, side: Side, readyAt: number): MatchState {
	const players = Object.fromEntries(
		ROLES.map((role) => [
			role,
			{
				...state[side].players[role],
				ultReadyAt: readyAt,
				ultHaste: ultHaste(state, side, role),
			},
		]),
	) as MatchState[Side]["players"];
	return { ...state, [side]: { ...state[side], players } };
}

const dragonTaken = (side: Side, type: Drake): MatchEvent => ({
	game: 1,
	minute: 15,
	second: 0,
	kind: "dragon",
	side,
	drake: type,
	zone: "dragon-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
});

describe("O13b · hextech hastens the ultimates", () => {
	it("gives an ultimate spent with hextech dragons the haste of each", () => {
		const state = holding(["hextech", "infernal", "hextech"]);
		const weights = weightsOf(state.context.rules, "fight");
		const up = upAt(state, AT);
		const spent =
			ultimatesIn(state, "fight", weights, up, AT).spent?.blue ?? [];
		expect(spent.length).toBeGreaterThan(0);
		for (const { role, readyAt } of spent) {
			const items = hasteOf(
				itemsIn(state, "blue", role),
				state.context.rules.items,
			);
			const rank = ultRank(levelIn(state, "blue", role)) as 1 | 2 | 3;
			const tenths = state.context.blue.ultimates[role].tenths;
			expect(readyAt).toBe(
				AT + ultCooldown(tenths, rank, items + 2 * rules.hextechHaste),
			);
		}
		for (const { role, readyAt } of ultimatesIn(state, "fight", weights, up, AT)
			.spent?.red ?? []) {
			const items = hasteOf(
				itemsIn(state, "red", role),
				state.context.rules.items,
			);
			const rank = ultRank(levelIn(state, "red", role)) as 1 | 2 | 3;
			const tenths = state.context.red.ultimates[role].tenths;
			expect(readyAt).toBe(AT + ultCooldown(tenths, rank, items));
		}
	});

	it("shortens what is left of a cooldown when a hextech dragon falls", () => {
		const before = cooling(
			cooling(holding(["hextech"]), "blue", AT + 200),
			"red",
			AT + 200,
		);
		const after = applyEvents(before, [dragonTaken("blue", "hextech")]);
		for (const role of ROLES) {
			const items = hasteOf(
				itemsIn(before, "blue", role),
				before.context.rules.items,
			);
			const old = 100 + items + rules.hextechHaste;
			expect(after.blue.players[role].ultReadyAt).toBe(
				AT + roundHalfEven(200 * old, old + rules.hextechHaste),
			);
			expect(after.red.players[role].ultReadyAt).toBe(AT + 200);
		}
	});

	// Finding of the E23 review: an item bought during the cooldown took part in
	// the cut, and plan 08 (#339) keeps items to the uses after them.
	it("cuts it by the haste it was cast with, not by an item bought since", () => {
		const event: MatchEvent = {
			...dragonTaken("blue", "ocean"),
			kind: "fight",
			zone: "lane-mid",
			spent: {
				blue: [{ role: "mid", resource: "ult", readyAt: AT + 200 }],
				red: [],
			},
		};
		delete event.drake;
		const cast = applyEvents(holding([]), [event]);
		const haste = (state: MatchState) =>
			hasteOf(itemsIn(state, "blue", "mid"), state.context.rules.items);
		const rich = {
			...cast,
			blue: { ...cast.blue, banked: ROLES.map(() => 12_000) },
		};
		expect(haste(cast)).toBe(0);
		expect(haste(rich)).toBeGreaterThan(0);
		const once = applyEvents(rich, [dragonTaken("blue", "hextech")]);
		const { hextechHaste } = rules;
		const first = roundHalfEven(200 * 100, 100 + hextechHaste);
		expect(once.blue.players.mid.ultReadyAt).toBe(AT + first);
		// Asserted apart: the rounding of the next cut can hide a lost haste.
		expect(once.blue.players.mid.ultHaste).toBe(hextechHaste);
		// The next one cuts what is left with the haste the first one gave.
		const twice = applyEvents(once, [dragonTaken("blue", "hextech")]);
		expect(twice.blue.players.mid.ultReadyAt).toBe(
			AT + roundHalfEven(first * (100 + hextechHaste), 100 + 2 * hextechHaste),
		);
	});

	it("leaves the cooldowns as they were with another type, or a ready ultimate", () => {
		const before = cooling(holding([]), "blue", AT + 200);
		const after = applyEvents(before, [dragonTaken("blue", "ocean")]);
		expect(after.blue.players).toEqual(before.blue.players);
		const ready = cooling(holding([]), "blue", AT - 5);
		expect(
			applyEvents(ready, [dragonTaken("blue", "hextech")]).blue.players,
		).toEqual(ready.blue.players);
	});
});

const vengeanceOf = (
	state: MatchState,
	kind: Parameters<typeof objectiveBonuses>[1],
	side: Side,
) =>
	objectiveBonuses(state, kind, AT)
		[side].filter((c) => c.key === "dragonVengeance")
		.reduce((total, c) => total + c.points, 0);

describe("O13c · dragon vengeance (#912)", () => {
	it("costs each side its dragons in a dragon's contest", async () => {
		await fc.assert(
			fc.property(noSoul, noSoul, (blue, red) => {
				const state = holding(blue, red);
				expect(vengeanceOf(state, "dragon", "blue")).toBe(
					0 - rules.vengeance * blue.length,
				);
				expect(vengeanceOf(state, "dragon", "red")).toBe(
					0 - rules.vengeance * red.length,
				);
			}),
		);
	});

	it("adds no cause without dragons", () => {
		const { blue, red } = objectiveBonuses(holding([]), "dragon", AT);
		expect([...blue, ...red].some((c) => c.key === "dragonVengeance")).toBe(
			false,
		);
	});

	it("counts in no other pit, the elder included", () => {
		const soul = holding(["infernal", "ocean", "cloud", "cloud"], ["infernal"]);
		for (const kind of ["elder", "baron", "herald", "grub"] as const) {
			expect(vengeanceOf(soul, kind, "blue")).toBe(0);
			expect(vengeanceOf(soul, kind, "red")).toBe(0);
		}
	});

	// Finding of the E23 review: the dragon a won fight goes for left it out.
	it("counts too when the winner of a fight goes for the dragon", () => {
		const until = AT + 60;
		const contested = (blue: readonly Drake[], red: readonly Drake[]) => {
			const state = holding(blue, red);
			const down = { respawnAt: until, diedAt: AT - 5 };
			const { top, mid } = state.red.players;
			return {
				...state,
				objectives: { ...state.objectives, dragon: 0 },
				red: {
					...state.red,
					players: {
						...state.red.players,
						top: { ...top, ...down },
						mid: { ...mid, ...down },
					},
				},
				window: { side: "blue", at: AT, until, lead: 2, started: true },
			} satisfies MatchState;
		};
		const vengeance = (blue: readonly Drake[], red: readonly Drake[]) =>
			Array.from({ length: 40 }, (_, seed) =>
				stepWindow(contested(blue, red), createRng(seed)).events.find(
					(e) => e.kind === "dragon",
				),
			)
				.filter((e) => e !== undefined)
				.map(
					(e) => e.causes.find((c) => c.key === "dragonVengeance")?.points ?? 0,
				);
		const taken = vengeance(["ocean"], ["cloud", "infernal"]);
		expect(taken.length).toBeGreaterThan(0);
		expect(new Set(taken)).toEqual(new Set([rules.vengeance]));
		expect(new Set(vengeance([], []))).toEqual(new Set([0]));
	});

	it("makes three against none harder for the side with three", () => {
		expect(rules.vengeance).toBeGreaterThan(0);
		const three = holding(["mountain", "cloud", "cloud"]);
		expect(vengeanceOf(three, "dragon", "blue")).toBeLessThan(
			vengeanceOf(three, "dragon", "red"),
		);
	});
});
