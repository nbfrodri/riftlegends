import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { lazy } from "../test/lazy";
import { matchSetup } from "./fixtures/setup";
import { MATCH_CONTESTS, playMatch } from "./loop";
import { gameSecond } from "./player-state";
import { LANES, type Lane, other } from "./state";

// #1597: every play reads the map at its own second (#1548). A push resolves
// its lanes at once, so a nexus tower or an inhibitor may fall later in the
// minute than a play resolved after it: that play sees it standing.

// 120 games in four parts of 30, as in the siege tests.
const PARTS = [0, 1, 2, 3];
const PART = 30;
const parts = PARTS.map((part) =>
	lazy(() =>
		Array.from({ length: PART }, (_, index) => {
			const setup = matchSetup({ seed: part * PART + index });
			return { rules: setup.match.rules, ...playMatch(setup, MATCH_CONTESTS) };
		}),
	),
);
const gamesOf = (part: number) => parts[part]?.() ?? [];

/** Points per hundredth of an open structure in a siege and in a fight (edge.ts). */
const RATIOS = [90_000, 144_000];

interface Down {
	readonly fell: number;
	readonly back: number;
}
const NEVER: Down = { fell: 0, back: 0 };

/** The base of one side as the facts told so far leave it. */
class Base {
	readonly towers: Record<Lane, number> = { top: 0, mid: 0, bot: 0 };
	readonly inhibitors: Record<Lane, Down> = {
		top: NEVER,
		mid: NEVER,
		bot: NEVER,
	};
	readonly nexus: Down[] = [NEVER, NEVER];

	fall(
		e: MatchEvent,
		rules: { inhibitorRespawn: number; nexusTowerRespawn: number },
	) {
		const fell = gameSecond(e.minute, e.second);
		const lane = e.zone.slice("lane-".length) as Lane;
		if (e.kind === "inhibitor") {
			this.inhibitors[lane] = { fell, back: fell + rules.inhibitorRespawn };
		} else if (e.tier === 4) {
			const slot = (this.nexus[0] as Down).back <= fell ? 0 : 1;
			this.nexus[slot] = { fell, back: fell + rules.nexusTowerRespawn };
		} else this.towers[lane]++;
	}

	nexusDown = (at: number) => this.nexus.filter((t) => t.back > at).length;
	inhibitorsDown = (at: number) =>
		LANES.filter((lane) => this.inhibitors[lane].back > at).length;
	/** Open structures in hundredths: a rebuilt nexus tower counts 80. */
	open = (at: number) =>
		(this.nexusDown(at) + this.inhibitorsDown(at)) * 100 +
		this.nexus.filter((t) => t.back > 0 && t.back <= at).length * 80;
}

const structural = (e: MatchEvent) =>
	e.kind === "tower" || e.kind === "inhibitor" || e.kind === "nexus";

describe("plays read the nexus towers and inhibitors at their second (#1597)", () => {
	it.each(PARTS)(
		"a structure is taken only when its way is open at its second, a lane tower in order (part %i)",
		(part) => {
			for (const { events, rules } of gamesOf(part)) {
				const bases: Record<Side, Base> = { blue: new Base(), red: new Base() };
				for (const e of events) {
					if (!structural(e)) continue;
					const lost = bases[other(e.side)];
					const at = gameSecond(e.minute, e.second);
					const where = `${e.minute}:${e.second} ${e.kind} ${e.zone}`;
					if (e.kind === "inhibitor") {
						const lane = e.zone.slice("lane-".length) as Lane;
						expect(lost.towers[lane], where).toBe(3);
					} else if (e.kind === "nexus") {
						expect(lost.nexusDown(at), where).toBe(2);
						expect(lost.inhibitorsDown(at), where).toBeGreaterThan(0);
					} else if (e.tier === 4) {
						expect(lost.inhibitorsDown(at), where).toBeGreaterThan(0);
					} else {
						// A lane tower is the next of its lane at its second.
						const lane = e.zone.slice("lane-".length) as Lane;
						expect(e.tier, where).toBe(lost.towers[lane] + 1);
					}
					lost.fall(e, rules);
				}
			}
		},
	);

	it.each(PARTS)(
		"a play's structures edge counts only those down at its second (part %i)",
		(part) => {
			let counted = 0;
			for (const { events, rules } of gamesOf(part)) {
				const bases: Record<Side, Base> = { blue: new Base(), red: new Base() };
				for (const e of events) {
					if (structural(e)) {
						bases[other(e.side)].fall(e, rules);
						continue;
					}
					const points = e.causes.find((c) => c.key === "structures")?.points;
					if (points === undefined) continue;
					counted++;
					const at = gameSecond(e.minute, e.second);
					const open = bases[other(e.side)].open(at) - bases[e.side].open(at);
					const where = `${e.minute}:${e.second} ${e.kind} ${e.zone}`;
					expect(open, where).not.toBe(0);
					expect(RATIOS, where).toContain(points / open);
				}
			}
			expect(counted).toBeGreaterThan(0);
		},
	);
});
