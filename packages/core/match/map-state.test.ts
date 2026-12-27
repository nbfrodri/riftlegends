import type { MatchEvent } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { SCALE } from "../math";
import { SHORT } from "./contests/reach";
import { type Loss, type Target, target } from "./contests/structure-fall";
import { pushChance } from "./contests/structures";
import { withBaron } from "./fixtures/baron";
import { matchSetup } from "./fixtures/setup";
import {
	felledNexusTower,
	fellInhibitor,
	fellNexusTower,
	inhibitorDown,
	LANES,
	type Lane,
	markStructure,
	NO_FALL,
	nexusTowersDown,
	rebuiltNexusTower,
	rebuiltNexusTowers,
	type SideMap,
} from "./map-state";
import { gameSecond } from "./player-state";
import { createMatch } from "./state";

// The map rules of a side: towers per lane, inhibitors that respawn and nexus
// towers that rebuild (#883, #904, #915). Pure functions, no game played.

const AT = 1000;
const RULES = { inhibitorRespawn: 300, nexusTowerRespawn: 180 };
const CLOSING = { closing: true, pressing: true, base: true, inner: true };
const PRESSING = { closing: false, pressing: true, base: true, inner: true };

/** Nothing has fallen and nothing falls later in the minute. */
const UNFALLEN = {
	nexusTowerFalls: [NO_FALL, NO_FALL],
	inhibitorFalls: { top: NO_FALL, mid: NO_FALL, bot: NO_FALL },
} as const;
const intact: Loss & Pick<SideMap, "towerSeconds"> = {
	towers: { top: 0, mid: 0, bot: 0 },
	towerSeconds: { top: [], mid: [], bot: [] },
	nexusTowers: [0, 0],
	inhibitors: { top: 0, mid: 0, bot: 0 },
	plates: { top: 0, mid: 0, bot: 0 },
	...UNFALLEN,
};
/** `intact` having lost `towers` in each lane, one a minute from 1:00. */
const lost = (towers: Record<Lane, number>): Loss => ({
	...intact,
	towers,
	towerSeconds: {
		top: Array.from({ length: towers.top }, (_, i) => (i + 1) * 60),
		mid: Array.from({ length: towers.mid }, (_, i) => (i + 1) * 60),
		bot: Array.from({ length: towers.bot }, (_, i) => (i + 1) * 60),
	},
});
/** Every lane's three towers are down. */
const open = lost({ top: 3, mid: 3, bot: 3 });
/** Only the inhibitor of `lane` is down at `AT`. */
const downIn = (lane: Lane, back = AT + 1): Loss => ({
	...open,
	inhibitors: { ...intact.inhibitors, [lane]: back },
});

const fall = (
	kind: "tower" | "inhibitor",
	zone: MatchEvent["zone"],
	tier?: 1 | 2 | 3 | 4,
): MatchEvent => ({
	game: 1,
	minute: 11,
	second: 5,
	kind,
	...(tier ? { tier } : {}),
	side: "blue",
	zone,
	kills: [],
	gold: { blue: 0, red: 0 },
	chance: 5000,
	causes: [],
});
// Second 5 of minute 11 is second 605 of the game.
const FELL = 605;

describe("inhibitorDown", () => {
	it("is false with every inhibitor standing", () => {
		expect(inhibitorDown(intact, AT)).toBe(false);
	});

	it.each(LANES)("is true with only the %s inhibitor down", (lane) => {
		expect(inhibitorDown(downIn(lane), AT)).toBe(true);
	});

	it("is true with all three down", () => {
		const all = {
			...UNFALLEN,
			inhibitors: { top: AT + 9, mid: AT + 9, bot: AT + 9 },
		};
		expect(inhibitorDown(all, AT)).toBe(true);
	});

	it("is down until the second it is back, and not after", () => {
		expect(inhibitorDown(downIn("mid", AT + 1), AT)).toBe(true);
		expect(inhibitorDown(downIn("mid", AT), AT)).toBe(false);
	});
});

describe("nexus towers", () => {
	it("counts the ones down at a second, up to the second they are back", () => {
		const towers = (nexusTowers: readonly [number, number]) => ({
			...UNFALLEN,
			nexusTowers,
		});
		const side = towers([AT + 1, AT + 2]);
		expect(nexusTowersDown(towers([0, 0]), AT)).toBe(0);
		expect(nexusTowersDown(towers([AT + 1, 0]), AT)).toBe(1);
		expect(nexusTowersDown(towers([0, AT + 1]), AT)).toBe(1);
		expect(nexusTowersDown(side, AT)).toBe(2);
		expect(nexusTowersDown(side, AT + 1)).toBe(1);
		expect(nexusTowersDown(side, AT + 2)).toBe(0);
	});

	it("counts the rebuilt ones: fallen before and back by then", () => {
		const towers = (nexusTowers: readonly [number, number]) => ({
			...UNFALLEN,
			nexusTowers,
		});
		expect(rebuiltNexusTowers(towers([0, 0]), AT)).toBe(0);
		expect(rebuiltNexusTowers(towers([AT, AT + 1]), AT)).toBe(1);
		expect(rebuiltNexusTowers(towers([AT, AT]), AT)).toBe(2);
	});

	it("the next one to fall is rebuilt only if it has fallen before", () => {
		expect(rebuiltNexusTower([0, 0], AT)).toBe(false);
		expect(rebuiltNexusTower([AT, 0], AT)).toBe(true);
		// The first is still down: the next to fall is the second, whole.
		expect(rebuiltNexusTower([AT + 1, 0], AT)).toBe(false);
		expect(rebuiltNexusTower([AT + 1, AT], AT)).toBe(true);
		expect(rebuiltNexusTower([AT, AT + 1], AT)).toBe(true);
		// Both still down: the next to fall has not been back yet.
		expect(rebuiltNexusTower([AT + 1, AT + 2], AT)).toBe(false);
	});

	it("a fall takes the first tower standing, and the second if the first is down", () => {
		expect(felledNexusTower([0, 0], AT, 9)).toEqual([9, 0]);
		expect(felledNexusTower([AT, 0], AT, 9)).toEqual([9, 0]);
		expect(felledNexusTower([AT + 1, 0], AT, 9)).toEqual([AT + 1, 9]);
	});
});

describe("target: towers per lane", () => {
	it.each(LANES)("goes through the %s lane towers one by one", (lane) => {
		for (const down of [0, 1, 2] as const) {
			const loser = lost({ ...intact.towers, [lane]: down });
			expect(target(loser, lane, AT, CLOSING)).toEqual({
				kind: "tower",
				tier: down + 1,
			});
		}
	});

	it("looks only at the lane pushed, not at the others", () => {
		const loser = lost({ top: 3, mid: 1, bot: 2 });
		expect(target(loser, "mid", AT, CLOSING)).toEqual({
			kind: "tower",
			tier: 2,
		});
		expect(target(loser, "bot", AT, CLOSING)).toEqual({
			kind: "tower",
			tier: 3,
		});
	});

	it("takes the inhibitor of the lane once its three towers are down, only when pressing", () => {
		expect(target(open, "top", AT, PRESSING)).toEqual({ kind: "inhibitor" });
		expect(target(open, "top", AT, SHORT)).toBeNull();
	});

	it("takes the inhibitor of a lane whose inhibitor is back, though another is down", () => {
		const loser = downIn("top");
		expect(target(loser, "mid", AT, PRESSING)).toEqual({ kind: "inhibitor" });
		expect(target(loser, "bot", AT, PRESSING)).toEqual({ kind: "inhibitor" });
		// The inhibitor of that lane is back at the second it respawns.
		expect(target(downIn("top", AT), "top", AT, PRESSING)).toEqual({
			kind: "inhibitor",
		});
	});
});

describe("target: nexus towers and the nexus with one inhibitor down (#915)", () => {
	it.each(LANES)(
		"opens the nexus towers when only the %s inhibitor is down",
		(lane) => {
			// The lane with its inhibitor down opens the nexus towers; the others
			// still have an inhibitor to take.
			for (const pushed of LANES) {
				expect(target(downIn(lane), pushed, AT, CLOSING)).toEqual(
					pushed === lane ? { kind: "tower", tier: 4 } : { kind: "inhibitor" },
				);
			}
		},
	);

	it("shows the nexus towers only to a push that closes", () => {
		expect(target(downIn("top"), "top", AT, PRESSING)).toBeNull();
		expect(target(downIn("top"), "top", AT, SHORT)).toBeNull();
	});

	it.each(LANES)(
		"takes the nexus with both towers down and only the %s inhibitor down",
		(lane) => {
			const loser = { ...downIn(lane), nexusTowers: [AT + 1, AT + 1] as const };
			expect(target(loser, lane, AT, CLOSING)).toEqual({ kind: "nexus" });
			expect(target(loser, lane, AT, PRESSING)).toBeNull();
			// A lane with its inhibitor standing still has it to take first.
			for (const pushed of LANES.filter((l) => l !== lane)) {
				expect(target(loser, pushed, AT, CLOSING)).toEqual({
					kind: "inhibitor",
				});
			}
		},
	);

	it("takes the nexus with all three inhibitors down too", () => {
		const loser = {
			...open,
			inhibitors: { top: AT + 1, mid: AT + 1, bot: AT + 1 },
			nexusTowers: [AT + 1, AT + 1] as const,
		};
		for (const lane of LANES) {
			expect(target(loser, lane, AT, CLOSING)).toEqual({ kind: "nexus" });
		}
	});

	it("does not take the nexus when both towers are down but one is back", () => {
		const loser = { ...downIn("top"), nexusTowers: [AT, AT + 1] as const };
		expect(target(loser, "top", AT, CLOSING)).toEqual({
			kind: "tower",
			tier: 4,
		});
	});

	it("does not take the nexus with its towers down and no inhibitor down", () => {
		const loser = { ...open, nexusTowers: [AT + 1, AT + 1] as const };
		// No lane to push: every inhibitor stands, so the inhibitor goes first.
		expect(target(loser, "top", AT, PRESSING)).toEqual({ kind: "inhibitor" });
		expect(target(loser, "top", AT, CLOSING)).toEqual({ kind: "inhibitor" });
	});

	it("leaves the nexus untouched once the inhibitor is back, before the push reaches it", () => {
		// The pushed lane's inhibitor stands again: it is taken, not the nexus.
		const loser = {
			...downIn("top", AT),
			nexusTowers: [AT + 1, AT + 1] as const,
		};
		expect(target(loser, "top", AT, CLOSING)).toEqual({ kind: "inhibitor" });
	});
});

describe("markStructure", () => {
	it("an inhibitor is back its respawn after it fell, in its lane only", () => {
		const marked = markStructure(intact, fall("inhibitor", "lane-mid"), RULES);
		expect(marked.inhibitors).toEqual({
			top: 0,
			mid: FELL + 300,
			bot: 0,
		});
		expect(marked.towers).toEqual(intact.towers);
		expect(marked.nexusTowers).toEqual([0, 0]);
	});

	it("a tower of a lane adds one to that lane only", () => {
		const marked = markStructure(
			{ ...intact, towers: { top: 1, mid: 2, bot: 0 } },
			fall("tower", "lane-mid", 3),
			RULES,
		);
		expect(marked.towers).toEqual({ top: 1, mid: 3, bot: 0 });
		// And when it fell, for the plays later in its minute (#1548).
		expect(marked.towerSeconds).toEqual({ top: [], mid: [FELL], bot: [] });
		expect(marked.inhibitors).toEqual(intact.inhibitors);
		expect(marked.nexusTowers).toEqual([0, 0]);
	});

	it("a nexus tower is back its respawn after it fell, and leaves the lanes alone", () => {
		const marked = markStructure(intact, fall("tower", "base-red", 4), RULES);
		expect(marked.nexusTowers).toEqual([FELL + 180, 0]);
		expect(marked.towers).toEqual(intact.towers);
		expect(marked.inhibitors).toEqual(intact.inhibitors);
		const both = markStructure(marked, fall("tower", "base-red", 4), RULES);
		expect(both.nexusTowers).toEqual([FELL + 180, FELL + 180]);
	});
});

describe("a structure that falls later in the minute stands until then (#1597)", () => {
	// A push resolves its lanes at once: a play resolved after it, at an
	// earlier second than a fall, reads the base as it was before the fall.
	const LATER = AT + 5;

	it("an inhibitor is down only from the second it fell", () => {
		const side = fellInhibitor(open, "mid", LATER, LATER + 300);
		expect(inhibitorDown(side, AT)).toBe(false);
		expect(inhibitorDown(side, LATER)).toBe(true);
		expect(target(side, "mid", AT, CLOSING)).toEqual({ kind: "inhibitor" });
		expect(target(side, "mid", LATER, CLOSING)).toEqual({
			kind: "tower",
			tier: 4,
		});
	});

	it("an inhibitor back and falling again is down only after it was back", () => {
		const side = fellInhibitor(
			{ ...intact, inhibitors: { ...intact.inhibitors, top: AT + 2 } },
			"top",
			LATER,
			LATER + 300,
		);
		expect(inhibitorDown(side, AT)).toBe(true);
		expect(inhibitorDown(side, AT + 2)).toBe(false);
		expect(inhibitorDown(side, LATER)).toBe(true);
	});

	it("a nexus tower is down only from the second it fell, and rebuilt until then", () => {
		const rebuilt = { ...intact, nexusTowers: [AT - 10, 0] as const };
		const side = fellNexusTower(rebuilt, LATER, LATER + 180);
		expect(side.nexusTowers).toEqual([LATER + 180, 0]);
		expect(nexusTowersDown(side, AT)).toBe(0);
		expect(rebuiltNexusTowers(side, AT)).toBe(1);
		expect(nexusTowersDown(side, LATER)).toBe(1);
		expect(rebuiltNexusTowers(side, LATER)).toBe(0);
	});

	it("the nexus falls only with both towers down at its second", () => {
		const towerDown = fellNexusTower(
			{ ...downIn("top", AT + 300), nexusTowers: [AT + 179, 0] as const },
			LATER,
			LATER + 180,
		);
		expect(target(towerDown, "top", AT, CLOSING)).toEqual({
			kind: "tower",
			tier: 4,
		});
		expect(target(towerDown, "top", LATER, CLOSING)).toEqual({
			kind: "nexus",
		});
	});

	it("markStructure keeps each fall and what was there before it", () => {
		const inhibitor = markStructure(
			intact,
			fall("inhibitor", "lane-mid"),
			RULES,
		);
		expect(inhibitor.inhibitorFalls.mid).toEqual({ second: FELL, before: 0 });
		const tower = markStructure(intact, fall("tower", "base-red", 4), RULES);
		expect(tower.nexusTowerFalls).toEqual([
			{ second: FELL, before: 0 },
			NO_FALL,
		]);
	});
});

describe("pushChance and the nexus towers rebuilt", () => {
	const state = (nexusTowers: readonly [number, number], minute: number) => {
		const game = createMatch(matchSetup());
		return { ...game, minute, red: { ...game.red, nexusTowers } };
	};
	const tower = (tier: 1 | 2 | 3 | 4, red: readonly [number, number]) =>
		pushChance(state(red, 30), "blue", { kind: "tower", tier }, 1800);

	it("a tower of a lane falls the same whether the nexus towers are rebuilt or not", () => {
		for (const tier of [1, 2, 3] as const) {
			expect(tower(tier, [1000, 1000])).toBe(tower(tier, [0, 0]));
		}
		expect(tower(4, [1000, 1000])).toBeGreaterThan(tower(4, [0, 0]));
	});

	it("the nexus ramp starts after minute 30: before it the chance is the one of minute 30", () => {
		const nexus = (minute: number) =>
			pushChance(state([0, 0], minute), "blue", { kind: "nexus" }, 1800);
		expect(nexus(29)).toBe(nexus(30));
		expect(nexus(31)).toBeGreaterThan(nexus(30));
	});

	it("no chance goes over certain, however long the game and with every buff on (#2073)", () => {
		const late = withBaron(state([0, 0], 58), 60);
		const buffs = { ...late.blue.buffs, herald: 60, elder: 60 };
		const all = { ...late, blue: { ...late.blue, buffs } };
		const at = gameSecond(58, 30);
		for (const kind of ["nexus", "inhibitor"] as const)
			expect(pushChance(all, "blue", { kind } as Target, at)).toBe(SCALE);
	});
});
