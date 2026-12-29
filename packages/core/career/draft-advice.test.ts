import {
	draftAdvice,
	draftView,
	STAFF_ATTRIBUTES,
	type StaffMember,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { difficultyOf } from "../ai/choose";
import { decideTurn } from "../draft/ai-decision";
import { turn } from "../draft/game";
import { max } from "../math/int";
import { metaTiers } from "../meta/power";
import { metaReading, readTiers } from "../meta/reading";
import { NEUTRAL_STYLE } from "../meta/region-style";
import { positionLevel } from "../staff/level";
import { draftTurn, type Fact, reread } from "./career.fixtures";
import { assistantRating } from "./draft-advice";
import { staffedCareer, staffPerson } from "./staff.fixtures";

type Game = ReturnType<typeof staffedCareer>["game"];
const team = "forge";
const view = (game: Game) => draftView.parse(game.query("draft.view", {}));
const ask = (game: Game) => draftAdvice.parse(game.query("draft.advice", {}));

function startSeries(game: Game) {
	while (!game.season()?.season?.pending) {
		const { day } = game.query("season.overview", {});
		if (day === null) throw new Error("no series");
		game.send("season.playDay", { day });
	}
	game.send("season.playSeries", { series: game.season()?.season?.pending });
}

function reach(game: Game, action: "ban" | "pick") {
	for (;;) {
		const { turn } = view(game);
		if (!turn) throw new Error("draft ended");
		if (turn.team === team && turn.action === action) return;
		draftTurn(game, team);
	}
}

function reopen(game: Game) {
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
}

const head = staffPerson("ana", team, { role: "headCoach" });
const assistant = staffPerson("bo", team, { role: "assistantCoach" });
const analyst = staffPerson("cy", team, { role: "analyst" });
const withAttributes = (
	person: StaffMember,
	values: Partial<StaffMember["attributes"]>,
) => ({
	...person,
	attributes: { ...person.attributes, ...values },
});

function decisionAt(game: Game) {
	const state = game.season()?.human?.state;
	const career = game.session().state.career;
	const next = state?.draft && turn(state.draft);
	if (
		!career ||
		!state?.config ||
		!state.content ||
		!next ||
		next.action === "roles"
	)
		throw new Error("no draft");
	const {
		config,
		content: { champions },
	} = state;
	const { action } = next;
	const reading = metaReading(
		{ careerSeed: 5, team, style: NEUTRAL_STYLE, analysis: 0, practice: 0 },
		{ current: career.meta },
		champions,
	);
	const decide = (tiers?: ReturnType<typeof readTiers>) =>
		decideTurn(
			state,
			config,
			{ ...next, action },
			{ personality: "comfort", difficulty: "easy" },
			"assist",
			tiers,
		);
	return {
		read: decide(readTiers(reading, champions)),
		actual: decide(metaTiers(career.meta, champions)),
		plain: decide(),
	};
}

describe("career draft advice (plan 29)", () => {
	it("T2–T3: bans and picks use the staff tiers and the team's AI breakdown", () => {
		const helper = withAttributes(assistant, { preparation: 0 });
		const { game } = staffedCareer([
			withAttributes(head, { metaReading: 0, analysis: 0 }),
			helper,
			withAttributes(analyst, { metaReading: 0, analysis: 0 }),
		]);
		startSeries(game);
		const readChoices = [];
		const trueChoices = [];
		for (const action of ["ban", "pick"] as const) {
			reach(game, action);
			const { read, actual, plain } = decisionAt(game);
			expect(actual).toEqual(plain);
			if (!read) throw new Error("no decision");
			const advice = ask(game);
			const { champion, components, total } = read.decision;
			expect(advice.options[0]).toEqual({ champion, components, total });
			expect(advice.options.map((o) => o.champion)).toEqual([
				champion,
				...read.decision.alternatives.slice(0, 2).map((o) => o.champion),
			]);
			expect(advice.assistant).toEqual({
				name: helper.name,
				level: positionLevel(helper.attributes, "assistantCoach"),
			});
			readChoices.push(read.decision);
			trueChoices.push(plain?.decision);
		}
		expect(readChoices).not.toEqual(trueChoices);
	});

	it("T1: the assigned assistant and advice survive a mid-draft reopen", () => {
		const { game } = staffedCareer();
		game.send("staff.assign", {
			team,
			post: { role: "assistantCoach" },
			person: "cy",
		});
		startSeries(game);
		reach(game, "pick");
		const advice = ask(game);
		expect(advice.assistant).toEqual({ name: "cy", level: 50 });
		expect(draftAdvice.safeParse({ ...advice, assistant: null }).success).toBe(
			false,
		);
		expect(ask(game)).toEqual(advice);
		reopen(game);
		expect(ask(game)).toEqual(advice);
	});

	it("T4: each of the three ratings can only raise difficulty", async () => {
		const levels = ["easy", "normal", "hard"];
		const level = (attributes: StaffMember["attributes"]) =>
			difficultyOf({
				personality: "balanced",
				coachRating: assistantRating(attributes),
			});
		const rating = fc.integer({ min: 0, max: 100 });
		const keys = ["preparation", "liveReading", "poolManagement"] as const;
		await fc.assert(
			fc.property(rating, rating, rating, rating, (a, b, c, more) => {
				const attributes = {
					...assistant.attributes,
					preparation: a,
					liveReading: b,
					poolManagement: c,
				};
				const before = level(attributes);
				const sum = a + b + c;
				expect(before).toBe(sum < 150 ? "easy" : sum < 240 ? "normal" : "hard");
				for (const key of keys) {
					const raised = { ...attributes, [key]: max(attributes[key], more) };
					expect(levels.indexOf(level(raised))).toBeGreaterThanOrEqual(
						levels.indexOf(before),
					);
				}
			}),
			{
				examples: [
					[49, 50, 50, 51],
					[50, 50, 50, 51],
					[79, 80, 80, 81],
					[80, 80, 80, 81],
				],
			},
		);
	});

	it("T5: changing all other attributes leaves the options intact", async () => {
		const options = (helper: StaffMember) => {
			const { game } = staffedCareer([head, helper, analyst]);
			startSeries(game);
			reach(game, "pick");
			return ask(game).options;
		};
		const expected = options(assistant);
		const keys = STAFF_ATTRIBUTES.filter(
			(key) => !["preparation", "liveReading", "poolManagement"].includes(key),
		);
		const ratings = fc.array(fc.integer({ min: 0, max: 100 }), {
			minLength: keys.length,
			maxLength: keys.length,
		});
		await fc.assert(
			fc.property(ratings, (values) => {
				const changes = Object.fromEntries(
					keys.map((key, i) => [key, values[i]]),
				);
				expect(options(withAttributes(assistant, changes))).toEqual(expected);
			}),
			{ numRuns: 12, examples: [[keys.map(() => 0)], [keys.map(() => 100)]] },
		);
	});

	it("T6–T7: every turn gives legal options without changing any fact", () => {
		const play = (asks: boolean) => {
			const { game } = staffedCareer();
			startSeries(game);
			const facts: Fact[] = [];
			let asked = 0;
			while (game.season()?.human?.state.phase !== "over") {
				const { turn, phase, availability } = view(game);
				const mine = turn?.team === team;
				if (asks && mine && (turn.action === "ban" || turn.action === "pick")) {
					const free = availability.filter((slot) => slot.status === "free");
					const { options } = ask(game);
					expect(options).toHaveLength(3);
					for (const { champion } of options)
						expect(free.some((slot) => slot.champion === champion)).toBe(true);
					asked++;
				}
				facts.push(
					...(phase === "result"
						? game.send("match.play", {})
						: game.send("draft.ai", mine ? { coach: true } : {})),
				);
			}
			if (asks) expect(asked).toBe(10);
			return facts;
		};
		expect(play(true)).toEqual(play(false));
	});

	it("T8: an empty post explicitly disables advice, even with a head coach", () => {
		const { game } = staffedCareer();
		game.send("staff.assign", {
			team,
			post: { role: "assistantCoach" },
			person: null,
		});
		startSeries(game);
		reach(game, "ban");
		expect(ask(game)).toMatchObject({ assistant: null, options: [] });
	});

	it.each(["current", "legacy"])("T8: promotion waits (%s)", (save) => {
		const { game } = staffedCareer();
		startSeries(game);
		reach(game, "ban");
		if (save === "legacy") {
			const { state } = game.session();
			const career = state.career;
			const human = career?.season.human;
			if (!career || !human) throw new Error("no series");
			const { staffPositions: _, ...old } = human;
			const season = { ...career.season, human: old };
			game.restore({
				...game.session(),
				state: reread({ ...state, career: { ...career, season } }),
			});
		}
		const advice = ask(game);
		game.send("staff.assign", {
			team,
			post: { role: "headCoach" },
			person: "bo",
		});
		reopen(game);
		expect(ask(game)).toEqual(advice);
		reach(game, "pick");
		expect(ask(game).assistant).toEqual({ name: "bo", level: 50 });
		while (game.season()?.human?.state.phase !== "over") draftTurn(game, team);
		startSeries(game);
		reach(game, "ban");
		expect(ask(game)).toMatchObject({ assistant: null, options: [] });
	});
});
