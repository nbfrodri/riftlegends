import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
	forgeAt,
	sackable,
} from "../../../../packages/core/career/career.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	type Fact,
	forge,
	player,
	saved,
} from "./career.fixtures";

// #1105 (plan 14 §6.2, I4 to I7): a career in a real SQLite file that its
// board sacks. Closed through the wait, a change of club or the end, it gives
// what playing on without closing gives.

const hosts = careerFolder();
/** Where the user keeps files, outside the careers folder. */
const outside = careerFolder();

interface League {
	stages: { id: string }[];
}

/**
 * Forge, at 0, plays its first season and closes at the final stop. The file
 * is then edited so the board sacks in 2027, with the playoffs still to play.
 */
async function firstSeason(seed: number) {
	const core = hosts.host({ fictional: forgeAt(0) });
	const game = client(core);
	const id = careerId(game.send("career.create", { ...forge, seed }));
	const { step } = player(forge.team, 1, 50);
	while (step(game));
	core.close();
	await core.settled();
	const db = new DatabaseSync(join(hosts.folder(), `${id}.sqlite`));
	const state = JSON.parse(
		String(db.prepare("SELECT state FROM state").get()?.state),
	);
	const { history, formats } = sackable(
		state.season.season.formats as League[],
	);
	state.history = history;
	state.season.season.formats = formats;
	// A reputation that opens every club, so that only the days without one,
	// which a reopened career must still count, keep the best from offering.
	state.records = [2024, 2025].map((season) => ({
		season,
		level: 10000,
		placement: 1,
		teams: 4,
		titles: [10000],
	}));
	db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
	db.close();
	return id;
}

const fileOf = (id: string) => join(hosts.folder(), `${id}.sqlite`);

/** Another career that starts where `id` was closed. */
const copyOf = (id: string, name: string) => {
	copyFileSync(fileOf(id), fileOf(name));
	return name;
};

interface Home {
	year: number;
	sacked?: unknown;
	ended?: string;
}
const homeOf = (game: Client) =>
	game.query("career.overview", {}) as never as Home;
const offersOf = (game: Client) =>
	game.query("career.offers", {}) as never as { offerId: string }[];

type Moment = "sacked" | "preseason" | "offers" | "moved" | "ended";

/** Where the wait is, to check that the closes hit what matters. */
function momentOf(game: Client, moved: boolean): Moment | null {
	const { sacked, ended, year } = homeOf(game);
	if (ended) return "ended";
	if (!sacked) return moved ? "moved" : null;
	if (offersOf(game).length) return "offers";
	return year === 2028 ? "preseason" : "sacked";
}

/**
 * Plays the career `id` to its end or to the preseason of 2029, one command at
 * a time, taking no offer or the first of the preseason. With `close`, the core
 * restarts after each command from the sacking on; with another club, after the
 * move and every third command, as each load costs. A command plays a whole day:
 * closing halfway through one is the business of the career-reopen tests.
 */
function playOn(id: string, answer: "accept" | "decline", close: boolean) {
	const load = () => {
		const core = hosts.host({ packaged: false });
		const game = client(core);
		if (!game.attempt("career.load", { id }).ok) throw new Error("not loaded");
		return { core, game };
	};
	let { core, game } = load();
	const facts: Fact[] = [];
	const closed = new Set<Moment>();
	let pending: string | undefined;
	let moved = false;
	let sinceMove = 0;
	const next = (home: Home): Fact[] => {
		const [offer] = home.sacked ? offersOf(game) : [];
		if (offer) {
			const take = answer === "accept" && home.year === 2028;
			moved ||= take;
			return game.send(take ? "career.acceptOffer" : "career.declineOffer", {
				offerId: offer.offerId,
			});
		}
		if (pending && !home.sacked)
			return game.send("season.simulateSeries", { series: pending });
		const { day } = game.query("season.overview", {}) as {
			day: number | null;
		};
		return day === null
			? game.send("career.nextSeason", {})
			: game.send("season.playDay", { day, maxSeries: 50 });
	};
	for (let commands = 0; commands < 500; commands++) {
		const home = homeOf(game);
		if (home.ended || home.year === 2029) {
			core.close();
			return { facts, closed, saved: saved(hosts.folder(), id), home };
		}
		const step = next(home);
		facts.push(...step);
		const announced = step.find(
			({ type }) => type === "competition.seriesPending",
		);
		pending = announced?.series as string | undefined;
		const moment = momentOf(game, moved);
		if (!close || !moment) continue;
		if (moment === "moved" && sinceMove++ % 3) continue;
		closed.add(moment);
		core.close();
		({ core, game } = load());
		expect(momentOf(game, moved)).toBe(moment);
	}
	throw new Error("The career never ended");
}

describe("a career sacked, waiting and with another club (#1105)", () => {
	const start = "start";
	let file: Buffer;
	// The offers of 2028 come from the seed alone: this one draws some.
	const SEED = 1;
	beforeAll(async () => {
		file = readFileSync(fileOf(await firstSeason(SEED)));
	});
	beforeEach(() => {
		// Each test has its own folder with a copy of the file.
		writeFileSync(fileOf(start), file);
	});

	it.each([
		["accept", ["sacked", "offers", "moved"]],
		["decline", ["sacked", "offers", "preseason", "ended"]],
	] as const)(
		"plays as if it had never closed when the user would %s the offers",
		(answer, moments) => {
			const reference = playOn(copyOf(start, "reference"), answer, false);
			const reopened = playOn(copyOf(start, "reopened"), answer, true);
			expect([...reopened.closed]).toEqual(
				expect.arrayContaining([...moments]),
			);
			expect(reopened.facts).toEqual(reference.facts);
			expect(reopened.saved).toEqual(reference.saved);
			expect(reopened.home).toEqual(reference.home);
		},
	);

	it("an ended career exports, imports as another one and takes no command (I5)", async () => {
		const id = copyOf(start, "ended");
		expect(playOn(id, "decline", false).home.ended).toBe("unemployed");
		const core = hosts.host({ packaged: false });
		const path = join(outside.folder(), "ended.rlcareer");
		const exported = await core.handle({
			id: 90,
			op: "export",
			career: id,
			path,
		});
		expect(exported.result.ok).toBe(true);
		const { result } = await core.handle({ id: 91, op: "import", path });
		if (!result.ok || !("id" in result)) throw new Error("not imported");
		const game = client(core);
		expect(game.attempt("career.load", { id: result.id }).ok).toBe(true);
		expect(homeOf(game).ended).toBe("unemployed");
		const { day } = game.query("season.overview", {}) as { day: number };
		expect(game.attempt("season.playDay", { day })).toMatchObject({
			ok: false,
			error: { code: "career-ended" },
		});
	});

	it("a monthly copy undoes the sacking, but not with ironman (I4)", async () => {
		const id = copyOf(start, "restored");
		const copy = "month-2026-12";
		const backups = join(hosts.folder(), "backups", id);
		mkdirSync(backups, { recursive: true });
		copyFileSync(fileOf(start), join(backups, `${copy}.sqlite`));
		expect(playOn(id, "decline", false).home.ended).toBe("unemployed");
		const ironman = (on: 0 | 1) => {
			const db = new DatabaseSync(fileOf(id));
			db.prepare("UPDATE meta SET ironman = ?").run(on);
			db.close();
		};
		ironman(1);
		const library = client(hosts.host({ packaged: false }));
		const restore = { action: "restore", id, copy };
		expect(await library.library(restore)).toMatchObject({
			ok: false,
			error: { code: "ironman" },
		});
		ironman(0);
		expect((await library.library(restore)).ok).toBe(true);
		expect(library.attempt("career.load", { id }).ok).toBe(true);
		expect(homeOf(library).sacked).toBeUndefined();
	});
});
