import { describe, expect, it } from "vitest";
import { keptOf, mailOf } from "../mail/mail.fixtures";
import { careerOf, change } from "../prestige.fixtures";
import { DILEMMAS } from "./catalogue";
import {
	type AskedGame,
	answer,
	askedBy,
	askedCareer,
	openOf,
	stepUntil,
	tells,
	untilAsked,
} from "./cycle.fixtures";
import { isMail } from "./shape";

// A decision in the manager's mail (plan 56, E1, E4 and G1; #2087): it waits
// there while it is open, unless the press or the fans ask, and is then kept.

const waiting = (game: AskedGame) =>
	mailOf(game as never).filter(({ kind }) => kind === "dilemma");
const kept = (game: AskedGame) =>
	keptOf(game as never, game.told).messages.filter(
		({ kind }) => kind === "dilemma",
	);

/** The board's own challenge, whatever Forge was asked for. */
function challenged() {
	const game = askedCareer({ rows: DILEMMAS });
	const { career } = careerOf(game);
	change(game, {
		objectives: career.objectives.map((objective) =>
			objective.kind === "placement"
				? { ...objective, target: "notLast" }
				: objective,
		),
	});
	untilAsked(game);
	return game;
}

describe("a decision in the mail", () => {
	it("waits until it is answered, and is then kept", () => {
		const game = challenged();
		const { id, day, objective } = openOf(game);
		expect(waiting(game)).toEqual([
			{
				...{ kind: "dilemma", id, day, situation: "board-challenge" },
				...{ asker: "board", text: 0, about: [] },
				figures: { place: 1, asked: "notLast" },
			},
		]);
		expect(kept(game)).toEqual([]);
		// What is new is told by the message that waits.
		const { waiting: marks } = keptOf(game as never, game.told);
		expect(Object.keys(marks)).toContain(id);
		answer(game, "accept");
		expect(waiting(game)).toEqual([]);
		expect(kept(game)).toMatchObject([
			{
				...{ situation: "board-challenge", asker: "board", text: 0 },
				...{ team: "forge", outcome: "answered" },
				// With what it gave and cost, as the card said it (#2090).
				option: { id: "accept", effects: [{ kind: "transfers" }, {}] },
				// The split it changed, to be named whenever it is read.
				objective,
			},
		]);
	});

	it("says that nobody answered", () => {
		const game = challenged();
		stepUntil(game, tells("dilemma.answered"));
		expect(waiting(game)).toEqual([]);
		expect(kept(game)).toMatchObject([{ option: null, outcome: "silent" }]);
	});

	it("is kept with the club left", () => {
		const game = challenged();
		const offerId = "offer-shoal";
		change(game, {
			offers: [{ team: "shoal", offerId, kind: "vacancy", expires: 400 }],
		});
		game.send("career.acceptOffer", { offerId });
		expect(waiting(game)).toEqual([]);
		expect(kept(game)).toMatchObject([
			{ team: "forge", option: null, outcome: "left" },
		]);
	});

	it("tells that it came to nothing", () => {
		const game = challenged();
		const { id } = openOf(game);
		const { career } = careerOf(game);
		change(game, { dilemmas: { ...career.dilemmas, open: null } });
		game.told.push({
			...{ type: "dilemma.settled", id, outcome: "void", team: "forge" },
			situation: "board-challenge",
			...{ reason: "personLeft", position: game.session().position },
		});
		const [message] = kept(game);
		expect(message).toMatchObject({ option: null, outcome: "void" });
		expect(message?.news).toBe(game.session().position);
	});

	it("goes last while no date is known (E4)", () => {
		const game = askedCareer({ level: 0 });
		untilAsked(game);
		expect(openOf(game).day).toBeNull();
		expect(mailOf(game as never).at(-1)?.kind).toBe("dilemma");
	});

	it("is not there if the press or the fans ask", () => {
		const game = askedCareer({
			rows: [askedBy("objectiveMet", { asker: "press" })],
		});
		untilAsked(game);
		expect(openOf(game).asker).toBe("press");
		expect(waiting(game)).toEqual([]);
		answer(game, null);
		expect(kept(game)).toEqual([]);
		expect(["press", "fans"].some((asker) => isMail(asker as never))).toBe(
			false,
		);
		expect(isMail("board")).toBe(true);
	});
});
