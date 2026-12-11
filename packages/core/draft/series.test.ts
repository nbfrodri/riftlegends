import { describe, expect, it } from "vitest";
import { DRAFT_ORDER } from "../draft-rules/order";
import type { CommandHandler, Outcome } from "../server/dispatcher";
import { takeSides } from "../test/take-sides";
import { type GameDraft, turn } from "./game";
import {
	finishGame,
	initialSeries,
	type SeriesState,
	seriesCommands,
} from "./series";

const T1 = "t1";
const GENG = "geng";
const POOL = Array.from({ length: 70 }, (_, i) => `c${i}`);

type Accepted = Extract<Outcome<SeriesState>, { ok: true }>;

const run = (
	state: SeriesState,
	kind: keyof typeof seriesCommands,
	payload: object,
) => (seriesCommands[kind] as CommandHandler<SeriesState>)(state, payload);

const ok = (outcome: Outcome<SeriesState>): Accepted => {
	if (!outcome.ok) throw new Error(JSON.stringify(outcome.error));
	return outcome;
};

const start = (extra: object = {}) =>
	ok(
		run(initialSeries, "series.start", {
			teams: [T1, GENG],
			format: "bo3",
			fearless: "hard",
			timer: false,
			pool: POOL,
			seed: 7,
			...extra,
		}),
	).state;

/** Picks the first champions each side can take; bans are empty. */
const draftGame = (state: SeriesState) => {
	let current = state;
	for (const step of DRAFT_ORDER) {
		const draft = current.draft;
		if (!draft) throw new Error("no draft");
		const team = turn(draft)?.team;
		if (step.action === "ban") {
			current = ok(run(current, "draft.ban", { team, champion: null })).state;
			continue;
		}
		const taken = new Set([
			...current.previous.flatMap((game) => Object.values(game).flat()),
			...draft.picks.blue,
			...draft.picks.red,
		]);
		const champion = POOL.find((c) => !taken.has(c));
		current = ok(run(current, "draft.pick", { team, champion })).state;
	}
	for (const side of ["blue", "red"] as const) {
		const draft = current.draft;
		if (!draft) throw new Error("no draft");
		const [top, jungle, mid, bot, support] = draft.picks[side];
		current = ok(
			run(current, "draft.roles", {
				team: draft[side],
				roles: { top, jungle, mid, bot, support },
			}),
		).state;
	}
	return current;
};

const playGame = (state: SeriesState, winner: string) => {
	let current = state;
	if (current.phase === "side") current = takeSides(current, T1);
	current = draftGame(current);
	// The winner is set by hand: these tests check the series, not the game.
	return finishGame(current, winner);
};

describe("start", () => {
	it("records the series and waits for the side choices", () => {
		const outcome = ok(
			run(initialSeries, "series.start", {
				teams: [T1, GENG],
				format: "bo1",
				fearless: "hard",
				timer: false,
				pool: POOL,
				seed: 7,
			}),
		);
		expect(outcome.facts.map((f) => f.type)).toEqual(["series.started"]);
		expect(outcome.state.phase).toBe("side");
	});

	it("rejects a pool too small for the worst case (F8)", () => {
		expect(
			run(initialSeries, "series.start", {
				teams: [T1, GENG],
				format: "bo5",
				fearless: "hard",
				timer: false,
				pool: POOL.slice(0, 59),
				seed: 1,
			}),
		).toEqual({
			ok: false,
			error: { code: "pool-too-small", params: { needed: 60, available: 59 } },
		});
	});

	it("happens only once", () => {
		expect(
			run(start(), "series.start", {
				teams: [T1, GENG],
				format: "bo1",
				fearless: "off",
				timer: false,
				pool: POOL,
				seed: 1,
			}),
		).toMatchObject({ ok: false, error: { code: "wrong-action" } });
	});

	it("must come before any other command", () => {
		expect(
			run(initialSeries, "draft.ban", { team: T1, champion: null }),
		).toMatchObject({ ok: false, error: { code: "wrong-action" } });
	});
});

describe("sides (S3)", () => {
	it("are chosen again after each game, and the draft waits for them", () => {
		const after = ok(playGame(start(), GENG)).state;
		expect(after.phase).toBe("side");
		expect(after.chooser).toBe(T1);
		expect(run(after, "draft.ban", { team: T1, champion: null })).toMatchObject(
			{ ok: false, error: { code: "wrong-action" } },
		);
	});
});

describe("formats (S1)", () => {
	it.each([
		["bo1", [T1], [1, 0]],
		["bo3", [T1, GENG, T1], [2, 1]],
		["bo5", [GENG, GENG, GENG], [0, 3]],
	] as const)("%s ends at the needed wins", (format, winners, wins) => {
		let state = start({ format, pool: POOL });
		let last: Accepted | undefined;
		for (const winner of winners) {
			last = ok(playGame(state, winner));
			state = last.state;
		}
		expect(state.phase).toBe("over");
		expect(last?.facts.at(-1)).toEqual({
			type: "series.finished",
			winner: winners.at(-1),
			wins,
		});
	});
});

describe("champions", () => {
	it("are checked against the series rules", () => {
		const won = ok(playGame(start(), T1)).state;
		let state = takeSides(won, GENG);
		for (const _ of DRAFT_ORDER.slice(0, 6)) {
			const team = turn(state.draft as GameDraft)?.team as string;
			state = ok(run(state, "draft.ban", { team, champion: null })).state;
		}
		// c0 was picked in game 1: hard fearless locks it for everyone.
		expect(run(state, "draft.pick", { team: GENG, champion: "c0" })).toEqual({
			ok: false,
			error: { code: "champion-unavailable", params: { champion: "c0" } },
		});
	});
});

describe("after the series (S4)", () => {
	it("every command is rejected", () => {
		const over = ok(playGame(start({ format: "bo1" }), T1)).state;
		for (const [kind, payload] of [
			["side.choose", { team: GENG, choice: "blue" }],
			["draft.ban", { team: T1, champion: null }],
			["match.play", {}],
		] as const) {
			expect(run(over, kind, payload)).toEqual({
				ok: false,
				error: { code: "series-over", params: {} },
			});
		}
	});
});

describe("roles after the draft (#1283)", () => {
	const ready = () => draftGame(takeSides(start(), T1));

	it("lets a team change its roles until the game is played", () => {
		const state = ready();
		const draft = state.draft as GameDraft;
		expect(state.phase).toBe("result");
		const side = draft.blue === T1 ? "blue" : "red";
		const [top, jungle, mid, bot, support] = draft.picks[side];
		const outcome = ok(
			run(state, "draft.roles", {
				team: T1,
				roles: { top: jungle, jungle: top, mid, bot, support },
			}),
		);
		expect(outcome.state.phase).toBe("result");
		expect((outcome.state.draft as GameDraft).roles[side]?.top).toBe(jungle);
		expect(outcome.facts.map((f) => f.type)).toEqual(["draft.rolesAssigned"]);
	});

	it("still rejects roles that are not the team's picks", () => {
		const state = ready();
		const outcome = run(state, "draft.roles", {
			team: T1,
			roles: { top: "x", jungle: "x", mid: "x", bot: "x", support: "x" },
		});
		expect(outcome).toMatchObject({
			ok: false,
			error: { code: "invalid-roles" },
		});
	});

	it("rejects a team that is not in the game", () => {
		const state = ready();
		const outcome = run(state, "draft.roles", {
			team: "other",
			roles: { top: "a", jungle: "b", mid: "c", bot: "d", support: "e" },
		});
		expect(outcome.ok).toBe(false);
	});

	it("rejects them once the game is over", () => {
		const state = ok(finishGame(ready(), T1)).state;
		const outcome = run(state, "draft.roles", {
			team: T1,
			roles: { top: "a", jungle: "b", mid: "c", bot: "d", support: "e" },
		});
		expect(outcome).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
	});

	it("does not let the user change the roles of a team the AI plays", () => {
		const state = ready();
		const draft = state.draft as GameDraft;
		const side = draft.blue === GENG ? "blue" : "red";
		const [top, jungle, mid, bot, support] = draft.picks[side];
		const withAi = {
			...state,
			config: {
				...(state.config as NonNullable<typeof state.config>),
				ai: [null, "coach"] as const,
			},
		};
		expect(
			run(withAi, "draft.roles", {
				team: GENG,
				roles: { top: jungle, jungle: top, mid, bot, support },
			}),
		).toMatchObject({ ok: false, error: { code: "not-your-turn" } });
	});
});
