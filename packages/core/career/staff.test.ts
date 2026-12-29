import {
	careerCommands,
	careerFacts,
	checkSavedCareer,
	contentDatabase,
	parseCommand,
} from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { openSession } from "../server/dispatcher";
import type { CareerSetup } from "./career";
import { careerCore, type Fact } from "./career.fixtures";
import { careerDispatcher } from "./handlers";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";
import { staffedCareer } from "./staff.fixtures";

// Plan 29, P1, P6, P7 and P8 (#1600): the manager puts the staff of the
// user's team in its positions with `staff.assign`, which the career keeps
// and saves; the AI's positions come from the content, and its promotions to
// head coach are facts of the career's start.

const careerOf = (game: ReturnType<typeof staffedCareer>["game"]) => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

const HEAD_COACH = { role: "headCoach" } as const;
const ASSISTANT = { role: "assistantCoach" } as const;
const PSYCHOLOGIST = { role: "psychologist" } as const;
const wrongAction = { ok: false, error: { code: "wrong-action" } };
const noChange = { ok: false, error: { code: "no-change" } };
const analyst = (slot: 0 | 1 | 2) => ({ role: "analyst", slot }) as const;

describe("P1 assigning a post", () => {
	it("puts a person of the user's staff in an empty post on the first day", () => {
		const { game } = staffedCareer();
		const facts = game.send("staff.assign", {
			team: "forge",
			post: PSYCHOLOGIST,
			person: "cy",
		});
		const before = { headCoach: "ana", assistantCoach: "bo", analysts: ["cy"] };
		const after = { headCoach: "ana", assistantCoach: "bo", analysts: [] };
		expect(facts).toEqual([
			{
				type: "staff.assigned",
				day: -1,
				team: "forge",
				post: PSYCHOLOGIST,
				person: "cy",
				before: { ...before, positionalCoaches: {} },
				after: { ...after, positionalCoaches: {}, psychologist: "cy" },
				position: expect.any(Number),
			},
		]);
		expect(careerOf(game).staffPositions).toEqual({ forge: facts[0]?.after });
		expect(
			contentDatabase.parse(game.query("content.database", {})).staff?.positions
				.forge,
		).toEqual(facts[0]?.after);
		for (const fact of facts) careerFacts.schema.parse(fact);
	});

	it("swaps two people in one command, and empties a post with nobody", () => {
		const { game } = staffedCareer();
		const [swapped] = game.send("staff.assign", {
			team: "forge",
			post: HEAD_COACH,
			person: "bo",
			swap: true,
		});
		expect(swapped?.after).toMatchObject({
			headCoach: "bo",
			assistantCoach: "ana",
		});
		const [emptied] = game.send("staff.assign", {
			team: "forge",
			post: HEAD_COACH,
			person: null,
		});
		expect(emptied?.after).not.toHaveProperty("headCoach");
		expect(careerOf(game).staffPositions.forge).toEqual(emptied?.after);
	});

	it("changes nothing, and has no fact, for the post a person holds", () => {
		const { game } = staffedCareer();
		const position = game.session().position;
		expect(
			game.attempt("staff.assign", {
				team: "forge",
				post: HEAD_COACH,
				person: "ana",
			}),
		).toMatchObject(noChange);
		expect(game.session().position).toBe(position);
		expect(careerOf(game).staffPositions).toEqual({});
	});

	it("tells no change by the positions, not by the slot asked for", () => {
		const { game } = staffedCareer();
		const position = game.session().position;
		// Forge has one analyst, Cy, in the first slot.
		const unchanged = [
			{ team: "forge", post: analyst(1), person: "cy" },
			{ team: "forge", post: analyst(2), person: null },
			{ team: "forge", post: analyst(1), person: null },
		];
		for (const payload of unchanged)
			expect(game.attempt("staff.assign", payload)).toMatchObject(noChange);
		expect(game.session().position).toBe(position);
	});

	it("puts an analyst in the next free slot, never past it", () => {
		const { game } = staffedCareer();
		expect(
			game.attempt("staff.assign", {
				team: "forge",
				post: analyst(2),
				person: "bo",
			}),
		).toMatchObject({ ok: false, error: { code: "invalid-command" } });
		const [added] = game.send("staff.assign", {
			team: "forge",
			post: analyst(1),
			person: "bo",
		});
		expect(added?.after).toEqual({
			headCoach: "ana",
			analysts: ["cy", "bo"],
			positionalCoaches: {},
		});
	});
});

describe("P6 only the user's team", () => {
	it("answers wrong-action for another team, or a person not of the team", () => {
		const { game } = staffedCareer();
		const attempts = [
			{ team: "shoal", post: HEAD_COACH, person: "dee" },
			{ team: "forge", post: HEAD_COACH, person: "dee" },
			{ team: "forge", post: ASSISTANT, person: "nobody" },
		];
		for (const payload of attempts)
			expect(game.attempt("staff.assign", payload)).toMatchObject(wrongAction);
		expect(careerOf(game).staffPositions).toEqual({});
	});

	it("answers wrong-action before the career and once the user is sacked", () => {
		const fresh = careerCore();
		const payload = { team: "forge", post: HEAD_COACH, person: null };
		expect(fresh.attempt("staff.assign", payload)).toMatchObject(wrongAction);
		const { game } = staffedCareer();
		const session = game.session();
		const career = careerOf(game);
		game.restore({
			...session,
			state: {
				...session.state,
				career: { ...career, sacked: { season: 2026, reason: "grave" } },
			},
		});
		expect(game.attempt("staff.assign", payload)).toMatchObject(wrongAction);
	});
});

describe("a change of club", () => {
	it("gives the old club back to its AI and starts from the new one's", () => {
		const { game } = staffedCareer();
		game.send("staff.assign", {
			team: "forge",
			post: HEAD_COACH,
			person: null,
		});
		const session = game.session();
		const offer = {
			offerId: "offer-2026-0-shoal",
			team: "shoal",
			expires: 900,
			kind: "vacancy",
		} as const;
		game.restore({
			...session,
			state: {
				...session.state,
				career: { ...careerOf(game), offers: [offer] },
			},
		});
		game.send("career.acceptOffer", { offerId: offer.offerId });
		expect(careerOf(game).staffPositions).toEqual({});
		const [moved] = game.send("staff.assign", {
			team: "shoal",
			post: PSYCHOLOGIST,
			person: "eli",
		});
		// Shoal's AI promoted its assistant, Dee, at the career's start (P8).
		expect(moved?.before).toEqual({
			headCoach: "dee",
			analysts: ["eli"],
			positionalCoaches: {},
		});
	});
});

describe("P7 a saved assignment", () => {
	const payload = { team: "forge", post: ASSISTANT, person: "cy", swap: true };

	it("answers a retry of the same command with the same facts, once", () => {
		const { game } = staffedCareer();
		const first = game.session();
		const command = parseCommand(careerCommands, {
			v: 1,
			sessionId: 1,
			kind: "staff.assign",
			expectedPosition: first.position,
			payload,
		});
		if (!command.ok) throw new Error("not a command");
		const once = careerDispatcher.handle(first, command.command);
		const again = careerDispatcher.handle(once.session, command.command);
		expect(again.response).toEqual(once.response);
		expect(again.session.position).toBe(once.session.position);
		expect(again.session.state).toBe(once.session.state);
	});

	it("reads back the positions it saved and goes on as if never closed", () => {
		const { game } = staffedCareer();
		game.send("staff.assign", payload);
		const session = game.session();
		const checked = checkSavedCareer(
			parseCareer({
				content: careerContent(session.state),
				...saveCareer(session.state),
			}),
		);
		if (!checked) throw new Error("not a career of this build");
		const setup: CareerSetup = session.state.setup;
		const read = openSession(session.id, readCareer(setup, checked, undefined));
		expect(read.state.career?.staffPositions).toEqual(
			careerOf(game).staffPositions,
		);
		const next = { team: "forge", post: HEAD_COACH, person: "bo", swap: true };
		const reopened = careerCore();
		reopened.restore({ ...session, state: read.state });
		expect(reopened.send("staff.assign", next)).toEqual(
			game.send("staff.assign", next),
		);
		expect(saveCareer(reopened.session().state)).toEqual(
			saveCareer(game.session().state),
		);
	});
});

describe("P8 the AI's head coach at the career's start", () => {
	it("promotes on a team without one, with a fact, and saves no positions", () => {
		const { game, created } = staffedCareer();
		const promoted = created.filter(({ type }) => type === "staff.promoted");
		expect(promoted).toEqual([
			{
				type: "staff.promoted",
				team: "shoal",
				person: "dee",
				from: ASSISTANT,
				position: expect.any(Number),
			},
		]);
		for (const fact of promoted) careerFacts.schema.parse(fact);
		expect(created.at(-1)).toBe(promoted.at(-1));
		expect(careerOf(game).staffPositions).toEqual({});
	});

	it("has no promotion without staff", () => {
		const { created } = staffedCareer([]);
		const types = created.map(({ type }: Fact) => type);
		expect(types).not.toContain("staff.promoted");
	});
});
