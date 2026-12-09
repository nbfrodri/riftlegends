import type { MatchEvent, Side } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { lazy } from "../test/lazy";
import { stepWindow } from "./contests/conversion";
import { OBJECTIVE_CONTESTS } from "./contests/objectives";
import { PIT_SIDE, pitSide } from "./contests/pit-side";
import { matchSetup } from "./fixtures/setup";
import { playGame } from "./play";
import { gameSecond } from "./player-state";
import { createMatch, type MatchState, other } from "./state";

// The map side favours its objectives (#363): with the pro of 2026, blue
// takes the grubs and the herald more often and red the dragons; the baron
// pit favours no side.

type Pit = "grub" | "dragon" | "herald" | "baron" | "elder";
const CONTEST: Record<Pit, number> = {
	grub: 0,
	dragon: 1,
	herald: 2,
	baron: 3,
	elder: 4,
};
const NEVER = {
	grub: 99_999,
	dragon: 99_999,
	herald: 99_999,
	baron: 99_999,
	elder: 99_999,
};
/** A minute the pit's objective is up in, from its first spawn. */
const MINUTE: Record<Pit, number> = {
	grub: 10,
	dragon: 7,
	herald: 17,
	baron: 22,
	elder: 30,
};

const base = lazy(() => createMatch(matchSetup()));

/** The state at `MINUTE[kind]` with only that objective up. */
function upState(kind: Pit): MatchState {
	const state = base();
	const soul = kind === "elder" ? { dragons: 4 } : {};
	return {
		...state,
		minute: MINUTE[kind],
		objectives: { ...NEVER, [kind]: 0 },
		blue: { ...state.blue, ...soul },
	};
}

/** The pit's event over its state, with the first seed that gives one. */
function pitEvent(kind: Pit): MatchEvent {
	const contest = OBJECTIVE_CONTESTS[CONTEST[kind]];
	if (!contest) throw new Error(`No contest for ${kind}`);
	for (let seed = 1; seed < 200; seed++) {
		const [event] = contest.resolve(
			upState(kind),
			createRng(deriveSeed(seed, 0)),
			20,
		);
		if (event) return { ...event, game: 1, minute: MINUTE[kind] };
	}
	throw new Error(`No ${kind} event`);
}

const pitPoints = (event: Pick<MatchEvent, "causes">) =>
	event.causes.find((c) => c.key === "pitSide")?.points ?? 0;

/** Points of the pit's side seen from `side`: what the cause adds to it. */
const favours = (kind: Pit, side: Side) =>
	(pitSide(kind)[side]?.points ?? 0) -
	(pitSide(kind)[other(side)]?.points ?? 0);

describe("the map side favours its objectives (#363)", () => {
	it("gives the grubs and the herald to blue's side, the dragon to red's and the baron and elder to none", () => {
		expect(favours("grub", "blue")).toBeGreaterThan(0);
		expect(favours("herald", "blue")).toBeGreaterThan(0);
		expect(favours("dragon", "red")).toBeGreaterThan(0);
		expect(favours("baron", "blue")).toBe(0);
		expect(favours("elder", "blue")).toBe(0);
	});

	it("is a fixed edge of one side, never of both", () => {
		for (const kind of Object.keys(CONTEST) as Pit[]) {
			const causes = pitSide(kind);
			expect(Boolean(causes.blue && causes.red), kind).toBe(false);
			for (const cause of [causes.blue, causes.red]) {
				if (cause) {
					expect(cause.key).toBe("pitSide");
					expect(cause.points).toBe(PIT_SIDE[kind]?.points);
				}
			}
		}
	});

	it.each(["grub", "dragon", "herald"] as const)(
		"explains the %s's contest with its side, seen from the winner",
		(kind) => {
			const event = pitEvent(kind);
			expect(pitPoints(event)).toBe(favours(kind, event.side));
		},
	);

	it.each(["baron", "elder"] as const)(
		"leaves the %s's contest without a side",
		(kind) => {
			expect(pitPoints(pitEvent(kind))).toBe(0);
		},
	);

	it("counts too when the winner of a fight goes for the objective", () => {
		// Blue won a fight at the dragon with two of red's down: red still
		// contests it with three up.
		const start = gameSecond(MINUTE.dragon, 5);
		const state = upState("dragon");
		const dead = (role: "top" | "mid") => ({
			...state.red.players[role],
			respawnAt: start + 30,
			diedAt: start - 5,
		});
		const contested: MatchState = {
			...state,
			red: {
				...state.red,
				players: { ...state.red.players, top: dead("top"), mid: dead("mid") },
			},
			window: {
				side: "blue",
				at: start,
				until: start + 30,
				lead: 2,
				started: true,
			},
		};
		const taken = Array.from({ length: 40 }, (_, seed) =>
			stepWindow(contested, createRng(seed)).events.find(
				(e) => e.kind === "dragon",
			),
		).filter((e) => e !== undefined);
		expect(taken.length).toBeGreaterThan(0);
		for (const event of taken) {
			expect(pitPoints(event)).toBe(favours("dragon", "blue"));
		}
	});

	it("shows in the breakdown of a game's objectives", () => {
		const { events } = playGame(matchSetup());
		const pits = events.filter(
			(e) => e.kind === "dragon" || e.kind === "grub" || e.kind === "herald",
		);
		expect(pits.some((e) => pitPoints(e) !== 0)).toBe(true);
		for (const event of events.filter((e) => e.kind === "baron")) {
			expect(pitPoints(event)).toBe(0);
		}
	});
});
