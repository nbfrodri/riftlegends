import { ROLES, type Role } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { createRng } from "../../rng/streams";
import type { ConversionWindow } from "../conversion-window";
import { matchSetup } from "../fixtures/setup";
import { gameSecond, type PlayerState } from "../player-state";
import { applyEvents, createMatch, type MatchState } from "../state";
import { aimsBaron } from "./baron-choice";
import { stepWindow } from "./conversion";
import { trySteal } from "./steal";

// A baron taken after a won fight can be stolen too (#1924): by a rival
// jungler who lived through it.

const start = gameSecond(28, 0);
/** When the fight ended and when its winner goes for the pit. */
const ended = start + 5;
const at = start + 30;
const NEVER = 99_999;
const seeds = Array.from({ length: 4000 }, (_, seed) => seed);

const created = createMatch(matchSetup());

/**
 * Minute 28 with a fight blue won, its window at `at` with the baron up, and
 * red's laners down until after it. `changed` changes the players of a side.
 */
function afterFight(
	changed: {
		readonly blue?: Partial<Record<Role, Partial<PlayerState>>>;
		readonly red?: Partial<Record<Role, Partial<PlayerState>>>;
	} = {},
	objective: "baron" | "dragon" = "baron",
): MatchState {
	const down = { diedAt: ended, respawnAt: at + 60 };
	const window: ConversionWindow = {
		side: "blue",
		at,
		until: at + 60,
		lead: 3,
		started: true,
	};
	const players = (side: "blue" | "red") =>
		Object.fromEntries(
			ROLES.map((role) => [
				role,
				{
					...created[side].players[role],
					...(side === "red" && ["top", "mid", "bot"].includes(role)
						? down
						: {}),
					...changed[side]?.[role],
				},
			]),
		) as unknown as MatchState["red"]["players"];
	return {
		...created,
		minute: 28,
		fought: ended,
		window,
		objectives: {
			grub: NEVER,
			herald: NEVER,
			elder: NEVER,
			dragon: NEVER,
			baron: NEVER,
			[objective]: 0,
		},
		blue: { ...created.blue, players: players("blue") },
		red: { ...created.red, players: players("red") },
	};
}

/** What blue's window takes with each seed, with the window it leaves. */
const takes = (state: MatchState, kind: "baron" | "dragon" = "baron") =>
	seeds.flatMap((seed) => {
		const { events, window } = stepWindow(
			{ ...state, context: { ...state.context, seed } },
			createRng(seed),
		);
		return events
			.filter((event) => event.kind === kind)
			.map((event) => ({ event, window }));
	});
const stolen = (taken: ReturnType<typeof takes>) =>
	taken.filter(({ event }) => event.steal);

describe("the baron after a won fight can be stolen (#1924)", () => {
	const all = takes(afterFight());

	it("by the rival jungler who lived through it, now and then", () => {
		const steals = stolen(all);
		expect(all.length).toBeGreaterThan(1000);
		expect(steals.length).toBeGreaterThan(0);
		expect(steals.length / all.length).toBeLessThan(0.1);
		for (const { event, window } of steals) {
			expect(event).toMatchObject({
				side: "red",
				zone: "baron-pit",
				steal: {
					jungler: created.context.red.players.jungle,
					controllingSide: "blue",
				},
			});
			expect(event.gold.blue).toBe(0);
			expect(event.gold.red).toBeGreaterThan(0);
			expect(event.causes.map(({ key }) => key)).toContain("stealOpening");
			// It ends what the winner of the fight was taking.
			expect(window).toBeNull();
			const after = applyEvents(afterFight(), [
				{ game: 1, minute: 28, ...event },
			]);
			expect([after.blue.barons, after.red.barons]).toEqual([0, 1]);
		}
		// The others are blue's, as without a steal.
		for (const { event } of all.filter(({ event }) => !event.steal))
			expect(event.side).toBe("blue");
	});

	it.each([
		["dead", { diedAt: ended, respawnAt: at + 1 }],
		["back from his death in it", { diedAt: ended - 20, respawnAt: ended + 1 }],
		["still in another play", { busyUntil: at + 1 }],
	])("never by one who is %s", (_, jungle) => {
		const taken = takes(afterFight({ red: { jungle } }));
		expect(taken.length).toBeGreaterThan(1000);
		expect(stolen(taken)).toEqual([]);
	});

	it("by one who was back before it ended", () => {
		const jungle = { diedAt: ended - 60, respawnAt: ended };
		expect(stolen(takes(afterFight({ red: { jungle } }))).length).toBe(
			stolen(all).length,
		);
	});

	// The pros' share of the baron after a fight counts only its winner's.
	it("so its winner goes for it a little more often, and takes it as often as the pros", () => {
		const share = 9750;
		const goes = (state: MatchState) => {
			const { rules } = state.context;
			type Shares = typeof rules.plays.baron.afterFight.first;
			const span: Shares[0] = [share, share, share];
			const all: Shares = [span, span, span];
			const afterFight = { first: all, later: all };
			const baron = { ...rules.plays.baron, afterFight };
			const plays = { ...rules.plays, baron };
			const context = { ...state.context, rules: { ...rules, plays } };
			return seeds.filter((seed) =>
				aimsBaron({ ...state, context: { ...context, seed } }, "blue", 3, at),
			).length;
		};
		const dead = { diedAt: ended, respawnAt: at + 1 };
		// One in 40 is stolen.
		expect(goes(afterFight())).toBe(seeds.length);
		const alone = goes(afterFight({ red: { jungle: dead } }));
		expect(alone / seeds.length).toBeCloseTo(share / 10_000, 2);
	});

	it("not so the dragon", () => {
		const taken = takes(afterFight({}, "dragon"), "dragon");
		expect(taken.length).toBeGreaterThan(1000);
		expect(stolen(taken)).toEqual([]);
	});
});

describe("only who is up defends the pit (#1924)", () => {
	const away = { diedAt: ended, respawnAt: at + 40 };
	const defended = (blue: Partial<Record<Role, Partial<PlayerState>>>) =>
		seeds.flatMap((seed) => {
			const state = afterFight({ blue });
			const context = { ...state.context, seed };
			return trySteal({ ...state, context }, "blue", 1, at)?.steal ?? [];
		});

	it("no more defenders than players up, and no Smite of a dead jungler", () => {
		const steals = defended({ jungle: away, top: away });
		expect(steals.length).toBeGreaterThan(0);
		for (const { defenders, opposingSmite } of steals) {
			expect(defenders).toBeLessThanOrEqual(3);
			expect(opposingSmite).toBe(false);
		}
		expect(defended({}).some(({ defenders }) => defenders > 3)).toBe(true);
	});
});
