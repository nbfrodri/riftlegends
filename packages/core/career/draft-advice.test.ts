import {
	draftAdvice,
	STAFF_ATTRIBUTES,
	type StaffMember,
} from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { difficultyOf } from "../ai/choose";
import { max } from "../math/int";
import { positionLevel } from "../staff/level";
import { draftTurn, type Fact, reread } from "./career.fixtures";
import { assistantRating } from "./draft-advice";
import {
	type AdviceGame,
	ask,
	decisionAt,
	reach,
	startSeries,
	view,
	withAttributes,
} from "./draft-advice.fixtures";
import { need } from "./search/search.fixtures";
import { staffedCareer, staffPerson } from "./staff.fixtures";

const team = "forge";

function reopen(game: AdviceGame) {
	const session = game.session();
	game.restore({ ...session, state: reread(session.state) });
}

const head = staffPerson("ana", team, { role: "headCoach" });
const assistant = staffPerson("bo", team, { role: "assistantCoach" });
const analyst = staffPerson("cy", team, { role: "analyst" });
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
		expect(view(game)).toMatchObject({ assistant: "none" });
		expect(ask(game)).toMatchObject({ assistant: null, options: [] });
	});

	it("reads the staff of the season's content, as their posts and the market do", () => {
		const { game } = staffedCareer();
		startSeries(game);
		reach(game, "ban");
		const session = game.session();
		const { career } = session.state;
		const running = career?.season.season;
		if (!career || !running) throw new Error("no season");
		const better = withAttributes(assistant, { preparation: 90 });
		const match = {
			...running.content.match,
			staff: [head, better, analyst],
		};
		const season = { ...running, content: { ...running.content, match } };
		game.restore({
			...session,
			state: {
				...session.state,
				career: { ...career, season: { ...career.season, season } },
			},
		});
		expect(ask(game).assistant).toEqual({
			name: "bo",
			level: positionLevel(better.attributes, "assistantCoach"),
		});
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
		expect(view(game)).toMatchObject({ assistant: "ready" });
		expect(ask(game)).toEqual(advice);
		reach(game, "pick");
		expect(ask(game).assistant).toEqual({ name: "bo", level: 50 });
		while (game.season()?.human?.state.phase !== "over") draftTurn(game, team);
		startSeries(game);
		reach(game, "ban");
		expect(view(game)).toMatchObject({ assistant: "none" });
		expect(ask(game)).toMatchObject({ assistant: null, options: [] });
	});

	describe("with a search (plan 58, E2)", () => {
		const search = (game: AdviceGame, person: string) =>
			game.send("search.start", { person, need });
		const finish = (game: AdviceGame) => {
			while (game.season()?.human?.state.phase !== "over")
				draftTurn(game, team);
		};

		it("gives no advice in a series that starts with the assistant away, also reopened or back in the middle", () => {
			const { game } = staffedCareer();
			search(game, "bo");
			startSeries(game);
			const posts = game.season()?.human?.staffPositions;
			expect(posts?.assistantCoach).toBe("bo");
			reach(game, "ban");
			const away = () => {
				expect(view(game)).toMatchObject({ assistant: "searching" });
				expect(ask(game)).toMatchObject({ assistant: null, options: [] });
			};
			away();
			reopen(game);
			away();
			game.send("search.cancel", { person: "bo" });
			away();
			reach(game, "pick");
			away();
			finish(game);
			startSeries(game);
			reach(game, "ban");
			expect(view(game)).toMatchObject({ assistant: "ready" });
			expect(ask(game).assistant).toMatchObject({ name: "bo" });
		});

		it("cannot start in the middle: it counts from the next series", () => {
			const { game } = staffedCareer();
			startSeries(game);
			reach(game, "ban");
			expect(game.attempt("search.start", { person: "bo", need }).ok).toBe(
				false,
			);
			expect(view(game)).toMatchObject({ assistant: "ready" });
			finish(game);
			const { day } = game.query("season.overview", {});
			game.send("season.playDay", { day });
			search(game, "bo");
			startSeries(game);
			reach(game, "ban");
			expect(view(game)).toMatchObject({ assistant: "searching" });
		});

		it("keeps the reading of the meta and every fact of the series", () => {
			const play = (person?: string) => {
				const { game } = staffedCareer();
				if (person) search(game, person);
				startSeries(game);
				reach(game, "ban");
				const advice = ask(game);
				finish(game);
				return { advice, facts: game.season()?.human?.facts };
			};
			const plain = play();
			expect(play("cy")).toEqual(plain);
			expect(play("bo").facts).toEqual(plain.facts);
		});
	});
});
