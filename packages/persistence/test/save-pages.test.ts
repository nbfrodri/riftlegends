import { statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type SeasonSession, saveSeason } from "@rift-legends/core";
import { describe, expect, it } from "vitest";
import { draftTurn } from "../../core/career/career.fixtures";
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

describe("a season in play", () => {
	const stateIn = (session: SeasonSession) => {
		const { loadContent: _, browse: __, ...kept } = session;
		return saveSeason(kept).state;
	};

	it("does not write again the finished games of the user's series (#1824)", () => {
		const game = core();
		game.send("season.create", season);
		const { pages, close } = career(stateIn(game.state()));
		/** The pages of each command of the draft, by games finished. */
		const written = new Map<number, number[]>();
		const [league] = season.competitions;
		expect(league?.stages[0]?.play.bestOf).toBe(3);
		while (game.state().human?.state.phase !== "over") {
			const { season: running, human } = game.state();
			if (human) draftTurn(game, "forge");
			else if (running?.pending)
				game.send("season.playSeries", { series: running.pending });
			else game.send("season.playDay", { day: 0 });
			const after = game.state().human?.state;
			const count = pages(stateIn(game.state()));
			if (
				!human ||
				!after ||
				after.matches.length !== human.state.matches.length
			)
				continue;
			const games = after.matches.length;
			written.set(games, [...(written.get(games) ?? []), count]);
		}
		close();
		expect([...written.keys()]).toEqual(expect.arrayContaining([0, 1]));
		for (const counts of written.values())
			expect(Math.max(...counts)).toBeLessThan(REST + 4);
	});

	it("does not write again the user's finished series while the day goes on (#2050)", () => {
		const game = core();
		game.send("season.create", season);
		while (game.state().human?.state.phase !== "over") {
			const { season: running, human } = game.state();
			if (human) draftTurn(game, "forge");
			else if (running?.pending)
				game.send("season.playSeries", { series: running.pending });
			else game.send("season.playDay", { day: 0 });
		}
		const { pages, close } = career(stateIn(game.state()));
		pages(stateIn(game.state()));
		const { day } = game.query("season.overview", {}) as { day: number };
		game.send("season.playDay", { day, maxSeries: 1 });
		const played = game.state();
		const human = JSON.stringify(played.human?.state.matches).length;
		expect(pages(stateIn(played)) * PAGE).toBeLessThan(human);
		close();
	});
});
