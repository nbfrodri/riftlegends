import { describe, expect, it } from "vitest";
import { abs } from "../../math";
import {
	type IdentityTemplate,
	TEMPLATES,
	withIdentities,
} from "../fixtures/identities";
import { matchSetup } from "../fixtures/setup";
import { createMatch, type MatchState } from "../state";
import { edge } from "./edge";

const CONTESTS = ["lane", "jungle", "fight", "objective", "siege"] as const;
type Contest = (typeof CONTESTS)[number];

const game = (blue: IdentityTemplate, red: IdentityTemplate) =>
	createMatch(withIdentities(matchSetup(), blue, red));
/** `state` while `minute` is played: its phase is the one edge reads. */
const at = (state: MatchState, minute: number) => ({ ...state, minute });
const causeOf = (state: MatchState, contest: Contest, key: string) =>
	edge(state, contest, {}, contest === "lane" ? "mid" : undefined).causes.find(
		(c) => c.key === key,
	)?.points ?? 0;
/** Blue's edge from `key` in every contest, in `CONTESTS` order. */
const row = (state: MatchState, key: string) =>
	CONTESTS.map((contest) => causeOf(state, contest, key));

describe("C7 · identity crossings in each contest (#351)", () => {
	it("engage over poke gives 4.5 points × 8 in fights and objectives, with no coherence when both have a plan (plan 41)", () => {
		const state = at(game(TEMPLATES.collapse, TEMPLATES.siege), 10);
		expect(row(state, "identity")).toEqual([0, 0, 360_000, 360_000, 0]);
		expect(row(state, "coherence")).toEqual([0, 0, 0, 0, 0]);
		expect(row(state, "damage")).toEqual([0, 0, 0, 0, 0]);
	});

	it("mirrors with the sides swapped", () => {
		const state = at(game(TEMPLATES.siege, TEMPLATES.collapse), 10);
		expect(row(state, "identity")).toEqual([0, 0, -360_000, -360_000, 0]);
	});

	it("tempo over scaling counts in the early game and scaling over tempo in the late one", () => {
		const state = game(TEMPLATES.earlyTempo, TEMPLATES.lateScaling);
		expect(row(at(state, 10), "identity")).toEqual([0, 0, 0, 320_000, 320_000]);
		expect(row(at(state, 20), "identity")).toEqual([0, 0, 0, 0, 0]);
		expect(row(at(state, 30), "identity")).toEqual([
			0, 0, 0, -320_000, -320_000,
		]);
	});

	it("pick over a blind team only from the mid game, in objectives", () => {
		const state = game(TEMPLATES.ambush, TEMPLATES.none);
		// Minute 14 is played from 13:00 to 14:00 (#1905).
		expect(row(at(state, 14), "identity")).toEqual([0, 0, 0, 0, 0]);
		expect(row(at(state, 15), "identity")).toEqual([0, 0, 0, 160_000, 0]);
	});
});

describe("C7 · coherence of a team with a plan (#351)", () => {
	it("adds 2.5 points in fights, objectives and sieges over a team without one", () => {
		const state = at(game(TEMPLATES.dive, TEMPLATES.none), 10);
		expect(row(state, "coherence")).toEqual([0, 0, 25_000, 25_000, 25_000]);
		expect(row(state, "identity")).toEqual([0, 0, 0, 0, 0]);
	});
});

describe("C8 · the global cap of 8 points in a contest (#351)", () => {
	/** Engage over poke, all-magic damage into a full frontline and lockdown on immobile carries. */
	const stacked = () => {
		const setup = withIdentities(
			matchSetup(),
			{
				...TEMPLATES.collapse,
				// Reliable CC on every blue champion; red's carries cannot move.
				top: { archetypes: ["engage"], ccKinds: ["knockup"] },
				jungle: { archetypes: ["engage"], ccKinds: ["knockup"] },
			},
			TEMPLATES.siege,
		);
		const blue = new Set(Object.values(setup.blue.roles));
		const red = new Set(Object.values(setup.red.roles));
		return createMatch({
			...setup,
			draft: {
				...setup.draft,
				champions: setup.draft.champions.map((c) =>
					blue.has(c.id) ? { ...c, split: [0, 100, 0] } : c,
				),
			},
			match: {
				...setup.match,
				champions: setup.match.champions.map((c) =>
					blue.has(c.id)
						? { ...c, cc: 9, mobility: 5 }
						: red.has(c.id)
							? { ...c, frontline: 10, mobility: 1 }
							: c,
				),
			},
		});
	};
	const KEYS = ["identity", "coherence", "damage", "lockdown"] as const;

	it("scales the four factors down past 8 base points, then multiplies only the crossing by 8 (plan 41)", () => {
		const state = at(stacked(), 10);
		const fight = KEYS.map((key) => causeOf(state, "fight", key));
		const [identity = 0, ...rest] = fight;
		// The cap works in base points: the crossing counts before its scale.
		const base = [identity / 8, ...rest];
		const size = base.reduce((sum, p) => sum + abs(p), 0);
		const net = base.reduce((sum, p) => sum + p, 0);
		// 4.5 − 3 + lockdown: 10.5 points or more of size before the cap.
		expect(identity % 8).toBe(0);
		expect(size).toBeLessThanOrEqual(80_000);
		expect(identity).toBeLessThan(8 * 45_000);
		expect(identity).toBeGreaterThan(0);
		expect(fight[2]).toBeLessThan(0);
		expect(net).toBeGreaterThan(0);
	});

	it("leaves a contest under the cap untouched, but for the crossing's scale", () => {
		const state = at(stacked(), 10);
		// Objectives: engage over poke and the damage profile, 7.5 base points.
		expect(causeOf(state, "objective", "identity")).toBe(8 * 45_000);
		expect(causeOf(state, "objective", "damage")).toBe(-30_000);
	});
});
