import { type MatchEvent, ROLES, type Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { fictionalMatchContent } from "./fixtures/content";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { type GoldPit, objectiveGold, withFirstTower } from "./objective-gold";
import { applyEvents, createMatch, type MatchState } from "./state";

const { economy } = fictionalMatchContent.rules;
const start = createMatch(matchSetup());
const AT = 0;

const event = (kind: MatchEvent["kind"], pay: object): MatchEvent => ({
	game: 1,
	minute: 1,
	second: AT,
	kind,
	side: "blue",
	zone: kind === "tower" ? "lane-mid" : "baron-pit",
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
	...(kind === "dragon" ? { drake: "cloud" as const } : {}),
	...(kind === "tower" ? { tier: 1 } : {}),
	...pay,
});

/** `state` with `roles` of blue down until the end. */
const down = (state: MatchState, roles: readonly Role[]): MatchState => {
	const players = { ...state.blue.players };
	for (const role of roles)
		players[role] = { ...players[role], respawnAt: 9999 };
	return { ...state, blue: { ...state.blue, players } };
};

/** Gold each blue player earned from `taken`, by role. */
const earned = (state: typeof start, taken: MatchEvent) => {
	const after = applyEvents(state, [taken]);
	return ROLES.map(
		(_, i) => (after.blue.paid[i] as number) - (state.blue.paid[i] as number),
	);
};

describe("objective gold of patch 26.1 (#893)", () => {
	it("has the patch's values, with their source in plan 08", () => {
		expect(economy).toMatchObject({
			grub: { killer: 30, each: 0 },
			dragon: { killer: 75, each: 0 },
			herald: { killer: 100, each: 0 },
			baron: { killer: 100, each: 150 },
			elder: { killer: 100, each: 150 },
			firstTower: 300,
		});
	});

	it.each<[GoldPit, number, number[]]>([
		["dragon", 75, [0, 75, 0, 0, 0]],
		["herald", 100, [0, 100, 0, 0, 0]],
		["baron", 850, [150, 250, 150, 150, 150]],
		["elder", 850, [150, 250, 150, 150, 150]],
	])(
		"a %s pays %i, the killer's part to the jungler",
		(kind, total, byRole) => {
			const pay = objectiveGold(start, kind, { blue: 1, red: 0 }, AT);
			expect(pay.gold).toEqual({ blue: total, red: 0 });
			expect(pay.finishers).toEqual({
				blue: { role: "jungle", gold: economy[kind].killer },
			});
			expect(earned(start, event(kind, pay))).toEqual(byRole);
		},
	);

	it("pays each grub to who killed it, on both sides of a split", () => {
		const pay = objectiveGold(start, "grub", { blue: 2, red: 1 }, AT);
		expect(pay.gold).toEqual({ blue: 60, red: 30 });
		expect(pay.finishers).toEqual({
			blue: { role: "jungle", gold: 60 },
			red: { role: "jungle", gold: 30 },
		});
		const taken = event("grub", { ...pay, grubs: { blue: 2, red: 1 } });
		const after = applyEvents(start, [taken]);
		expect(after.blue.paid[1]).toBe((start.blue.paid[1] as number) + 60);
		expect(after.red.paid[1]).toBe((start.red.paid[1] as number) + 30);
	});

	it("with the jungler down, the killer is another player who is up", () => {
		const killer = (roles: Role[]) =>
			objectiveGold(down(start, roles), "dragon", { blue: 1, red: 0 }, AT)
				.finishers.blue?.role;
		expect(killer(["jungle"])).toBe("bot");
		expect(killer(["jungle", "bot"])).toBe("mid");
		expect(killer(["jungle", "bot", "mid", "top"])).toBe("support");
	});

	it("with every free player away, the killer is one still standing in the fight, never a dead one", () => {
		const second = 100;
		const players = { ...start.blue.players };
		// All five in a fight until 1:50: the jungler died at 1:35, the ADC falls
		// at 1:45 and is still up; the rest stay.
		const until = { busyUntil: 110 };
		for (const role of ROLES) players[role] = { ...players[role], ...until };
		players.jungle = { ...players.jungle, diedAt: 95, respawnAt: 130 };
		players.bot = { ...players.bot, diedAt: 105, respawnAt: 140 };
		const state = { ...start, blue: { ...start.blue, players } };
		const pay = (now: MatchState) =>
			objectiveGold(now, "baron", { blue: 1, red: 0 }, second);
		expect(pay(state).finishers.blue).toEqual({ role: "bot", gold: 100 });
		// With the five dead nobody kills it: the killer's part is not paid.
		const wiped = down(start, ROLES);
		expect(pay(wiped).finishers).toEqual({});
		expect(pay(wiped).gold).toEqual({ blue: 750, red: 0 });
		expect(earned(wiped, event("baron", pay(wiped)))).toEqual([
			150, 150, 150, 150, 150,
		]);
	});

	it("pays the first tower of the game 300 more, and no other", () => {
		const tower = event("tower", { gold: { blue: economy.tower[0], red: 0 } });
		const [first, second] = withFirstTower(start, [tower, tower]);
		expect(first?.gold.blue).toBe(economy.tower[0] + 300);
		expect(first?.firstTower).toBe(300);
		expect(second).toEqual(tower);
		const after = applyEvents(start, [tower]);
		expect(
			withFirstTower(after, [{ ...tower, side: "red" }])[0],
		).not.toHaveProperty("firstTower");
	});

	it("splits the 300 of the first tower among the five, 60 each, in any lane", () => {
		const tower = event("tower", { gold: { blue: economy.tower[0], red: 0 } });
		const [first] = withFirstTower(start, [tower]) as [MatchEvent];
		expect(earned(start, first)).toEqual(
			earned(start, tower).map((gold) => gold + 60),
		);
	});

	it.each(Array.from({ length: 20 }, (_, seed) => seed))(
		"every game pays its pits and one first tower so, seed %i",
		(seed) => {
			const { events } = playMatch(matchSetup({ seed }), MATCH_CONTESTS);
			const towers = events.filter((e) => e.kind === "tower");
			expect(towers.map((e) => e.firstTower)).toEqual(
				towers.map((_, i) => (i === 0 ? 300 : undefined)),
			);
			for (const e of events) {
				if (!(e.kind in { dragon: 1, herald: 1, baron: 1, elder: 1 })) continue;
				const { killer, each } = economy[e.kind as GoldPit];
				expect(e.gold[e.side]).toBe(killer + 5 * each);
				expect(e.finishers?.[e.side]?.gold).toBe(killer);
			}
		},
	);
});
