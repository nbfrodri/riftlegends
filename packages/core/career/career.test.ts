import { careerFacts } from "@rift-legends/contracts";
import { describe, expect, it } from "vitest";
import { CONTENT_VERSION, SIM_VERSION } from "../version";
import {
	CAREER_ID,
	careerCore,
	GAME_VERSION,
	SCHEMA_VERSION,
} from "./career.fixtures";

// The career module (plan 13, P1): `career.create` starts a career with one
// state and one position, and the season's commands run inside it.

const forge = { team: "forge", content: "fictional", seed: 7 };

/** The next day the season plays. */
const firstDay = (game: ReturnType<typeof careerCore>) =>
	(game.query("season.overview", {}) as { day: number }).day;

describe("career.create (C1)", () => {
	it("starts the career with its id, the team and the four versions", () => {
		const game = careerCore();
		const [created, ...rest] = game.send("career.create", forge);
		expect(created).toEqual({
			type: "career.created",
			position: 0,
			id: CAREER_ID,
			team: "forge",
			content: "fictional",
			seed: 7,
			sacking: true,
			gameVersion: GAME_VERSION,
			contentVersion: CONTENT_VERSION,
			simVersion: SIM_VERSION,
			schemaVersion: SCHEMA_VERSION,
		});
		expect(careerFacts.schema.safeParse(created).success).toBe(true);
		expect(rest[0]).toMatchObject({
			type: "season.created",
			seed: 7,
			humanTeam: "forge",
		});
	});

	it("creates the season of its content set, with the user's team in it", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const overview = game.query("season.overview", {}) as {
			year: number;
			competitions: { id: string }[];
		};
		expect(overview.year).toBe(2026);
		expect(overview.competitions.map(({ id }) => id)).toEqual(["rift-league"]);
		const profile = game.query("team.profile", { team: "forge" });
		expect(profile).toMatchObject({ team: { id: "forge" } });
	});

	it("copies the content once and keeps reading its copy", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const copy = game.session().state.career?.content;
		expect(game.loads).toEqual({ fictional: 1, real: 0 });
		game.send("season.playDay", { day: firstDay(game) });
		const options = game.query("series.options", {}) as {
			teams: { id: string }[];
		};
		expect(options.teams.map(({ id }) => id)).toContain("forge");
		expect(game.session().state.career?.content).toBe(copy);
		expect(game.loads).toEqual({ fictional: 1, real: 0 });
	});

	it("rejects a team that is not in the content, and changes nothing", () => {
		const game = careerCore();
		const before = game.session();
		expect(
			game.attempt("career.create", { ...forge, team: "T1" }),
		).toStrictEqual({
			ok: false,
			error: { code: "invalid-format", params: { path: "team" } },
		});
		expect(game.session()).toBe(before);
	});

	it("does not create a second career in the same session", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const before = game.session();
		expect(
			game.attempt("career.create", { ...forge, team: "shoal" }),
		).toMatchObject({ ok: false, error: { code: "wrong-action" } });
		expect(game.session()).toBe(before);
	});
});

describe("one state and one position (C2)", () => {
	it("emits the career and its season as one block of positions in a row", () => {
		const game = careerCore();
		const response = game.attempt("career.create", forge);
		if (!response.ok) throw new Error(JSON.stringify(response.error));
		const types = response.facts.map(({ type }) => type);
		expect(types.slice(0, 2)).toEqual(["career.created", "season.created"]);
		expect(response.facts.map(({ position }) => position)).toEqual(
			response.facts.map((_, index) => index),
		);
		expect(response.position).toBe(response.facts.length);

		const day = game.attempt("season.playDay", { day: firstDay(game) });
		if (!day.ok) throw new Error(JSON.stringify(day.error));
		expect(day.facts.map(({ position }) => position)).toEqual(
			day.facts.map((_, index) => response.position + index),
		);
		expect(game.session().position).toBe(day.position);
	});

	it("rejects a season command before the career exists, and changes nothing", () => {
		const game = careerCore();
		const before = game.session();
		expect(game.attempt("season.playDay", { day: 0 })).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		expect(game.attempt("draft.ai", {})).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		expect(game.session()).toBe(before);
	});

	it("keeps state and position when the season rejects a command", () => {
		const game = careerCore();
		game.send("career.create", forge);
		const before = game.session();
		const response = game.attempt("season.playSeries", { series: "nope" });
		expect(response.ok).toBe(false);
		expect(game.session()).toBe(before);
	});

	it("answers the season's queries before the career exists as an empty season", () => {
		const game = careerCore();
		expect(game.query("season.overview", {})).toEqual({
			year: 0,
			day: null,
			competitions: [],
		});
		expect(game.query("competition.schedule", {})).toEqual([]);
	});
});

describe("the sacking option (plan 14 §6, D1 and D11)", () => {
	it("is on by default, in the creation fact and in the state", () => {
		const game = careerCore();
		const [created] = game.send("career.create", forge);
		expect(created).toMatchObject({ sacking: true });
		expect(game.session().state.career?.sacking).toBe(true);
	});

	it("can start off", () => {
		const game = careerCore();
		const [created] = game.send("career.create", { ...forge, sacking: false });
		expect(created).toMatchObject({ sacking: false });
		expect(game.session().state.career?.sacking).toBe(false);
	});

	it("cannot be turned on later in a career that chose it (D11)", () => {
		const game = careerCore();
		game.send("career.create", { ...forge, sacking: false });
		const before = game.session();
		expect(game.attempt("career.enableSacking", {})).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		expect(game.session()).toBe(before);
	});

	it("needs a career to be turned on", () => {
		expect(careerCore().attempt("career.enableSacking", {})).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
	});

	it("is turned on once in a career saved before the option (I6)", () => {
		const game = careerCore();
		game.send("career.create", { ...forge, sacking: false });
		const { state } = game.session();
		const { career } = state;
		if (!career) throw new Error("no career");
		game.restore({
			...game.session(),
			state: { ...state, career: { ...career, sackingChosen: false } },
		});
		expect(game.send("career.enableSacking", {})).toMatchObject([
			{ type: "career.sackingEnabled" },
		]);
		expect(game.session().state.career?.sacking).toBe(true);
		// Once on, it stays on and does not repeat.
		expect(game.attempt("career.enableSacking", {})).toMatchObject({
			ok: false,
			error: { code: "wrong-action" },
		});
		expect(game.session().state.career?.sacking).toBe(true);
	});
});
