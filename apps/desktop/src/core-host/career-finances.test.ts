import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type ClubBudget, careerClubFans } from "@rift-legends/contracts";
import { openCareer } from "@rift-legends/persistence";
import { describe, expect, it, vi } from "vitest";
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

// Plan 30, H3 (#1612): the money of a career in a real SQLite file. Its facts
// are all that is kept of it, so closing right after the budgets or after
// «Pedir más» gives what playing on without closing gives.

const hosts = careerFolder();
const fileOf = (id: string) => join(hosts.folder(), `${id}.sqlite`);

/** Creates a career of four teams and plays `seasons` whole ones. */
function careerAfter(seasons: number) {
	const core = hosts.host({ league: 4 });
	const game = client(core);
	const id = careerId(game.send("career.create", forge));
	for (let season = 0; season < seasons; season++) {
		playSeason(game);
		game.send("career.nextSeason", {});
	}
	core.close();
	return id;
}

/** Plays to the final stop. */
function playSeason(game: Client) {
	const facts: Fact[] = [];
	const { step } = player(forge.team, 1, 50);
	for (let block = step(game); block; block = step(game)) facts.push(...block);
	return facts;
}

/** As a save from before the budgets: the facts that told them say nothing. */
function withoutBudgets(id: string) {
	const db = new DatabaseSync(fileOf(id));
	db.exec(`UPDATE facts SET type = 'old.fact',
		fact = json_object('position', position, 'type', 'old.fact')
		WHERE type = 'finance.budgetSet'`);
	db.close();
}

const load = (id: string) => {
	const core = hosts.host({ packaged: false });
	const game = client(core);
	const loaded = game.attempt("career.load", { id });
	expect(loaded.ok).toBe(true);
	return { core, game };
};
const budgetsOf = (facts: readonly Fact[]) =>
	(facts.find(({ type }) => type === "finance.budgetSet")?.clubs ??
		[]) as object[];
const money = (game: Client) => game.query("career.finances", {});

const fansOf = (game: Client, team: string) =>
	careerClubFans.parse(game.query("career.clubFans", { team }));

/** Asks, plays the season and opens the next one, closing at each step or never. */
function playOn(id: string, close: boolean) {
	let { core, game } = load(id);
	const reopen = () => {
		const before = money(game);
		if (close) {
			core.close();
			({ core, game } = load(id));
		}
		expect(money(game)).toEqual(before);
	};
	reopen();
	const facts = game.send("finance.askMore", {});
	reopen();
	facts.push(...playSeason(game));
	reopen();
	facts.push(...game.send("career.nextSeason", {}));
	reopen();
	const view = money(game);
	core.close();
	return { facts, view };
}

describe("the money of a career closed and reopened (H3)", () => {
	it.each([
		["in its first season", 0, false],
		["saved before the budgets, in its first season", 0, true],
		["saved before the budgets, in its second season", 1, true],
	] as const)(
		"%s: asks, carries over and saves as if it had never closed",
		(_, seasons, old) => {
			const id = careerAfter(seasons);
			if (old) withoutBudgets(id);
			copyFileSync(fileOf(id), fileOf("never-closed"));
			const reference = playOn("never-closed", false);
			const reopened = playOn(id, true);
			expect(reopened).toEqual(reference);
			expect(reference.view).toMatchObject({
				season: 2027 + seasons,
				request: null,
				transferBudget: { parts: { granted: 0 } },
			});
			const { carryover } = (
				reference.view.transferBudget as { parts: { carryover: number } }
			).parts;
			expect(carryover).toBeGreaterThan(0);
			// The fans of every club moved in that preseason (#2014).
			expect(budgetsOf(reference.facts)).toHaveLength(4);
			for (const club of budgetsOf(reference.facts))
				expect(club).toHaveProperty("fans.place");
			const { state, facts } = saved(hosts.folder(), id);
			// The copy's facts still name the career it was copied from.
			const untouched = JSON.stringify(
				saved(hosts.folder(), "never-closed").facts,
			).replaceAll(id, "<id>");
			expect(facts).toEqual(JSON.parse(untouched));
			expect(JSON.stringify(state)).not.toContain('"finances"');
		},
	);

	it("tells who moved the fans of each club, the same once reopened (#2018)", () => {
		const { core, game } = load(careerAfter(1));
		const { clubs } = fansOf(game, forge.team);
		expect(clubs).toHaveLength(4);
		const places = new Set<number>();
		const champions = new Set<string>();
		for (const { team } of clubs) {
			const { moved } = fansOf(game, team);
			if (!moved) throw new Error(`the fans of ${team} did not move`);
			expect(moved.reasons.reduce((sum, { amount }) => sum + amount, 0)).toBe(
				moved.change.fans,
			);
			places.add(moved.placement ?? 0);
			expect(moved.squad).toHaveLength(5);
			if (moved.titles.length) champions.add(team);
			expect(moved.rivals.map((won) => won.team)).not.toContain(team);
		}
		expect([...places].sort()).toEqual([1, 2, 3, 4]);
		expect(champions.size).toBeGreaterThan(0);
		core.close();
	});

	it("tells what the sponsors pay more or less than the season before, year after year (#2018)", () => {
		const core = hosts.host({ league: 4 });
		const game = client(core);
		const paidIn = (facts: readonly Fact[]) =>
			new Map(
				(budgetsOf(facts) as (ClubBudget & { team: string })[]).map(
					({ team, income }) => [team, income.parts.sponsorship],
				),
			);
		let before = paidIn(game.send("career.create", forge));
		expect(before.size).toBe(4);
		// The first change is from what the seeds were paid; the next, from its own.
		for (const year of [2027, 2028]) {
			playSeason(game);
			const paid = paidIn(game.send("career.nextSeason", {}));
			const change = (team: string) =>
				(paid.get(team) ?? 0) - (before.get(team) ?? 0);
			const teams = [...paid.keys()];
			const told = teams.map((team) => {
				const { season, moved } = fansOf(game, team);
				expect(season).toBe(year);
				return moved?.change.sponsorship;
			});
			expect(told).toEqual(teams.map(change));
			expect(told.some(Boolean)).toBe(true);
			before = paid;
		}
		core.close();
	});

	it("reads only the facts from the start of the season in play, which it finds once", () => {
		const id = careerAfter(1);
		const prepare = vi.spyOn(DatabaseSync.prototype, "prepare");
		const store = openCareer(fileOf(id));
		const { financeFacts } = store.load();
		store.close();
		const sql = prepare.mock.calls
			.map(([text]) => text)
			.find((text) => text.includes("finance.budgetSet"));
		prepare.mockRestore();
		expect(financeFacts).toMatchObject([
			{ type: "finance.budgetSet", season: 2027 },
		]);
		const db = new DatabaseSync(fileOf(id));
		const plan = db
			.prepare(`EXPLAIN QUERY PLAN ${sql}`)
			.all()
			.map(({ detail }) => detail);
		db.close();
		// A subquery that ran once per row would say CORRELATED (#1961).
		expect(plan).toEqual([
			"SEARCH facts USING INTEGER PRIMARY KEY (rowid>?)",
			"SCALAR SUBQUERY 1",
			"SCAN facts",
		]);
	});
});
