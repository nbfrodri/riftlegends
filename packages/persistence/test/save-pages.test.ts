import { rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type SeasonSession, saveCareer, saveSeason } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { careerCore, draftTurn } from "../../core/career/career.fixtures";
import { core, season } from "../../core/competition/season-human.fixtures";
import { createCareer, openCareer } from "../index";
import { meta, peek, tempDir } from "./toy";

// #2050 and #1824: a save writes the pages of the state that change, not the
// whole of it. What it writes is counted in the pages of the log, which do not
// depend on the machine. Real SQLite files.

const dir = tempDir();
const file = () => join(dir(), "career.sqlite");
const PAGE = 4096;

/** A career file whose commands save `state`, and what each one wrote. */
function career(first: string) {
	const record = (state: string, position: number, key: string) => ({
		state,
		position,
		gameDate: "2026-01-01",
		last: { expectedPosition: position, key, facts: [] },
	});
	const store = createCareer(file(), {
		meta,
		content: "{}",
		record: record(first, 0, "create"),
	});
	const other = new DatabaseSync(file());
	return {
		store,
		/** Saves and gives the pages it left in the log. */
		pages(state: string, key = "k") {
			other.exec("PRAGMA wal_checkpoint(TRUNCATE)");
			store.save(record(state, 0, key));
			return Math.floor(statSync(`${file()}-wal`).size / PAGE);
		},
		close() {
			other.close();
			store.close();
		},
	};
}

/** Fifty pages in which a shift of one byte changes every page. */
const LONG = Array.from({ length: 40_000 }, (_, n) => n).join();
const stateOf = (tail: string) => JSON.stringify({ long: LONG, tail });

/** What a save writes besides the state: the career's other tables. */
const REST = 8;

describe("the pages a save writes", () => {
	it("are those of the state that change, when it grows, shrinks or stays", () => {
		const { pages, store, close } = career(stateOf(""));
		for (const tail of ["a", "abc", "x".repeat(3_000), "b"]) {
			expect(pages(stateOf(tail))).toBeLessThan(REST);
			expect(store.load().state).toBe(stateOf(tail));
		}
		close();
	});

	it("do not depend on the length of the command's key", () => {
		const { pages, store, close } = career(stateOf(""));
		for (const length of [32, 57, 58, 57, 200, 1]) {
			expect(pages(stateOf("a"), "k".repeat(length))).toBeLessThan(REST);
			expect(store.load().last.key).toHaveLength(length);
		}
		close();
	});

	it("are all of them once, when the state outgrows its room", () => {
		const { pages, close } = career(stateOf(""));
		const grown = (tail: string) => stateOf(LONG + tail);
		expect(pages(grown(""))).toBeGreaterThan((2 * LONG.length) / PAGE);
		expect(pages(grown("é"))).toBeLessThan(REST);
		close();
	});

	it("keep the state readable as plain JSON in the file, and when reopened", () => {
		const { pages, close } = career(stateOf(""));
		pages(stateOf("ñ"));
		close();
		const saved = peek(file(), (db) =>
			db.prepare("SELECT state FROM state").get(),
		);
		expect(JSON.parse(String(saved?.state))).toEqual({ long: LONG, tail: "ñ" });
		const reopened = openCareer(file());
		expect(reopened.load().state).toBe(stateOf("ñ"));
		reopened.close();
	});
});

const stateIn = (session: SeasonSession) => {
	const { loadContent: _, browse: __, ...kept } = session;
	return saveSeason(kept).state;
};

/** Commands kept of each game of the user's series: the first ones. */
const KEPT = 4;

/**
 * The user's series of three, drafted to its end, and an AI series after it.
 * Played when the file loads, not inside a test: under load it took most of
 * the 5 s of one (#1423).
 */
function played() {
	const game = core();
	game.send("season.create", season);
	/** The states after the first commands with each number of games finished. */
	const drafts = new Map<number, string[]>();
	while (game.state().human?.state.phase !== "over") {
		const { season: running, human } = game.state();
		if (human) draftTurn(game, "forge");
		else if (running?.pending)
			game.send("season.playSeries", { series: running.pending });
		else game.send("season.playDay", { day: 0 });
		const now = game.state();
		if (!now.human || now.human.state.phase === "over") continue;
		const games = now.human.state.matches.length;
		const states = drafts.get(games) ?? [];
		if (states.length < KEPT) drafts.set(games, [...states, stateIn(now)]);
	}
	const over = game.state();
	const finished = stateIn(over);
	const { day } = game.query("season.overview", {}) as { day: number };
	game.send("season.playDay", { day, maxSeries: 1 });
	return { drafts, over, finished, next: stateIn(game.state()) };
}
const { drafts, over, finished, next } = played();

describe("a season in play", () => {
	it("does not write again the finished games of the user's series (#1824)", () => {
		expect([...drafts.keys()]).toEqual(expect.arrayContaining([0, 1]));
		for (const [first = "", ...later] of drafts.values()) {
			const { pages, close } = career(first);
			expect(later).toHaveLength(KEPT - 1);
			for (const state of later) expect(pages(state)).toBeLessThan(REST + 4);
			close();
			rmSync(file());
		}
	});

	it("does not write again the user's finished series while the day goes on (#2050)", () => {
		const { pages, close } = career(finished);
		const matches = JSON.stringify(over.human?.state.matches).length;
		expect(pages(next) * PAGE).toBeLessThan(matches);
		close();
	});

	it("does not write it again when the contracts or the managers change (#2050)", () => {
		const game = careerCore();
		game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 3,
		});
		const { state } = game.session();
		if (!state.career) throw new Error("no career");
		const { contracts, managers, season: created } = state.career;
		const { pages, close } = career("");
		const saved = (change: Partial<typeof state.career>) =>
			pages(
				saveCareer({
					...state,
					career: {
						...state.career,
						season: { ...created, ...over },
						...change,
					},
				} as typeof state).state,
			);
		saved({});
		const [contract] = contracts;
		const [manager] = managers;
		if (!contract || !manager) throw new Error("no contract or manager");
		expect(saved({ contracts: [...contracts, contract] })).toBeLessThan(20);
		expect(saved({ managers: [...managers, manager] })).toBeLessThan(20);
		close();
	});
});
