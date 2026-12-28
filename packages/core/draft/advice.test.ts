import { type DraftView, draftAdvice } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { min } from "../math/int";
import {
	coachActs,
	draftGame,
	draftUntil,
	POOL,
	playOut,
	USER,
	type UserSeries,
	userSeries,
} from "./user-series.fixtures";

const rejected = {
	ok: false,
	error: { code: "wrong-action", params: { expected: "human" } },
};

describe("draft.advice (plan 59)", () => {
	it("N5: gives three legal options, each with its breakdown, and the same again", async () => {
		await fc.assert(
			fc.property(fc.nat(2 ** 31), (seed) => {
				draftGame(userSeries({ seed }), (series, { turn, ...view }) => {
					if (turn?.action !== "ban" && turn?.action !== "pick")
						return coachActs(series);
					const advice = series.advice();
					expect(draftAdvice.parse(advice)).toEqual(advice);
					expect(advice).toMatchObject({
						game: view.game,
						team: USER,
						action: turn.action,
					});
					const free = view.availability
						.filter(({ status }) => status === "free")
						.map(({ champion }) => champion);
					const champions = advice.options.map(({ champion }) => champion);
					expect(new Set(champions).size).toBe(3);
					for (const { champion, components, total } of advice.options) {
						expect(free).toContain(champion);
						const sum = components.reduce((all, { points }) => all + points, 0);
						expect(sum).toBe(total);
					}
					expect(series.advice()).toEqual(advice);
					coachActs(series);
				});
			}),
			{ numRuns: 5 },
		);
	});

	it("N5: explains an option as the coach does when it takes it", () => {
		const series = userSeries();
		let compared = 0;
		draftGame(series, (_, { turn }) => {
			const advice =
				turn?.action === "ban" || turn?.action === "pick"
					? series.advice()
					: null;
			const [decided] = series.send("draft.ai", { coach: true });
			const same = advice?.options.find(
				({ champion }) => champion === decided?.champion,
			);
			if (!advice || !same) return;
			expect(decided).toMatchObject({ step: advice.step, ...same });
			expect(decided?.reply).toEqual(same.reply);
			compared++;
		});
		expect(compared).toBeGreaterThan(0);
	});

	it("N5: gives what is left when fewer than three champions are free", () => {
		// The smallest pool of a game leaves one champion to its last pick.
		const seen = new Set<number>();
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const pool = POOL.slice(0, 20);
			const series = userSeries({ seed, fearless: "off", pool });
			draftGame(series, (_, { turn, availability }) => {
				if (turn?.action === "side" && turn.options.includes("last"))
					return void series.send("side.choose", {
						team: USER,
						choice: "last",
					});
				if (turn?.action === "pick") {
					const free = availability.filter(({ status }) => status === "free");
					const { options } = series.advice();
					expect(options).toHaveLength(min(3, free.length));
					seen.add(options.length);
				}
				coachActs(series);
			});
		}
		expect([...seen].sort()).toEqual([1, 2, 3]);
	});

	/** The coach plays every turn; with `asks`, after giving its advice. */
	const coached =
		(asks: boolean) =>
		(series: UserSeries, { turn }: DraftView) => {
			if (asks && (turn?.action === "ban" || turn?.action === "pick"))
				series.advice();
			coachActs(series);
		};

	it("N6: asking in every turn changes no fact of the draft handed over after", async () => {
		await fc.assert(
			fc.property(fc.nat(2 ** 31), (seed) => {
				const drafted = (asks: boolean) =>
					draftGame(userSeries({ seed }), coached(asks));
				expect(drafted(true)).toEqual(drafted(false));
			}),
			{ numRuns: 10 },
		);
	});

	it("N6: asking in every turn changes no fact of the series", () => {
		const played = (asks: boolean) =>
			playOut(userSeries({ format: "bo3" }), coached(asks));
		expect(played(true)).toEqual(played(false));
	});

	it("N7: only answers in a ban or pick of the user", () => {
		const series = userSeries();
		const asked = new Set<string>();
		for (let guard = 0; guard < 60; guard++) {
			const { turn, phase } = series.view();
			const mine = turn?.team === USER;
			const drafting = turn?.action === "ban" || turn?.action === "pick";
			asked.add(`${mine ? "mine" : "rival"} ${turn?.action ?? phase}`);
			if (mine && drafting) expect(series.query("draft.advice").ok).toBe(true);
			else expect(series.query("draft.advice")).toEqual(rejected);
			if (phase === "over") break;
			if (phase === "result") series.send("match.play");
			else series.send("draft.ai", mine ? { coach: true } : {});
		}
		expect([...asked].sort()).toEqual([
			"mine ban",
			"mine pick",
			"mine roles",
			"mine side",
			"rival ban",
			"rival over",
			"rival pick",
			"rival result",
			"rival roles",
			"rival side",
		]);
	});

	it("N7: a turn that passes leaves the advice of the next one", () => {
		const series = userSeries();
		const step = () => {
			draftUntil(series, (t) => t.team === USER && t.action === "ban");
			return series.advice().step;
		};
		const first = step();
		coachActs(series);
		expect(step()).toBeGreaterThan(first);
	});
});
