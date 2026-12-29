import { careerFacts, checkSavedCareer } from "@rift-legends/contracts";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Career } from "./career";
import { careerCore, type Fact, forgeAt, reread } from "./career.fixtures";
import { managerReputation, nextManagerIndex } from "./managers";
import type { OpenOffer } from "./offers";
import {
	careerContent,
	parseCareer,
	readCareer,
	saveCareer,
} from "./saved-career";
import { handOver, retireIdle } from "./succession";

// Plan 52, H1 to H4 and D1 (#1761): a club without a manager hires one from
// the pool, or a new one, once no offer of it to the user is open.

type Game = ReturnType<typeof careerCore>;

const careerOf = (game: Game): Career => {
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
};

const change = (game: Game, over: Partial<Career>) => {
	const session = game.session();
	const career = { ...careerOf(game), ...over };
	game.restore({ ...session, state: { ...session.state, career } });
};

const offerOf = (team: string, expires = 900): OpenOffer => ({
	offerId: `offer-${team}`,
	team,
	expires,
	kind: "vacancy",
});

/** Forge is the user's in a league of four; `vacant` clubs have sacked theirs. */
function newCareer(vacant: readonly string[] = [], over: Partial<Career> = {}) {
	const game = careerCore({ fictional: forgeAt() });
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { managers, aiBoards } = careerOf(game);
	const boards = new Map(aiBoards);
	for (const { id, team } of managers) {
		const board = team && vacant.includes(team) && boards.get(team);
		if (team && board) boards.set(team, { ...board, dismissed: id });
	}
	change(game, {
		managers: managers.map((manager) =>
			manager.team && vacant.includes(manager.team)
				? { ...manager, team: null }
				: manager,
		),
		aiBoards: boards,
		...over,
	});
	return game;
}

const managerOf = (career: Career, team: string) =>
	career.managers.find((manager) => manager.team === team);

const hires = (facts: readonly Fact[]) =>
	facts.filter(({ type }) => type === "career.managerHired");

/** The best record a manager can have: it reaches any club. */
const champion = (season: number) => ({
	season,
	level: 10000,
	placement: 1,
	teams: 10,
	titles: [10000, 10000],
});

/** Another manager for the pool, as good as its `records` say. */
const idle = (career: Career, n: number, records: Career["records"] = []) => {
	const [model] = career.managers;
	if (!model) throw new Error("no manager");
	return {
		...model,
		id: `manager-${n}`,
		nick: `idle${n}`,
		team: null,
		records,
	};
};

const playDay = (game: Game) => {
	const { day } = game.query("season.overview", {}) as { day: number };
	const pending = game.season()?.season?.pending;
	return pending
		? game.send("season.simulateSeries", { series: pending })
		: game.send("season.playDay", { day, maxSeries: 1 });
};

describe("H1 a club without a manager hires one", () => {
	it("when the user leaves it: vacancy and hire in the block of the move", () => {
		const game = newCareer([], { offers: [offerOf("shoal")] });
		const facts = game.send("career.acceptOffer", { offerId: "offer-shoal" });
		const hired = managerOf(careerOf(game), "forge");
		expect(hired?.since).toBe(2026);
		expect(facts).toContainEqual(
			expect.objectContaining({ type: "career.vacancyOpened", team: "forge" }),
		);
		expect(hires(facts)).toMatchObject([{ team: "forge", manager: hired?.id }]);
		for (const fact of facts)
			expect(careerFacts.schema.safeParse(fact).success).toBe(true);
	});

	it("waits while its offer to the user is open, and hires once turned down", () => {
		const game = newCareer(["shoal"], { offers: [offerOf("shoal")] });
		for (let n = 0; n < 4; n++) expect(hires(playDay(game))).toEqual([]);
		expect(managerOf(careerOf(game), "shoal")).toBeUndefined();
		const facts = game.send("career.declineOffer", { offerId: "offer-shoal" });
		expect(hires(facts)).toMatchObject([{ team: "shoal" }]);
		expect(managerOf(careerOf(game), "shoal")).toBeDefined();
	});

	it("hires in the block where its offer lapses", () => {
		const game = newCareer(["shoal"]);
		const { day } = game.query("season.overview", {}) as { day: number };
		change(game, { offers: [offerOf("shoal", day)] });
		let facts = playDay(game);
		while (careerOf(game).offers.length) {
			expect(hires(facts)).toEqual([]);
			facts = playDay(game);
		}
		expect(facts.map(({ type }) => type)).toContain("career.offerExpired");
		expect(hires(facts)).toMatchObject([{ team: "shoal" }]);
	});

	it("hires when the user takes another club's offer", () => {
		const game = newCareer(["shoal"], {
			offers: [offerOf("shoal"), offerOf("breakwater")],
		});
		const facts = game.send("career.acceptOffer", {
			offerId: "offer-breakwater",
		});
		expect(
			hires(facts)
				.map(({ team }) => team)
				.sort(),
		).toEqual(["forge", "shoal"]);
	});

	it("fills the club of a sacked user, who then takes another one", () => {
		const game = newCareer([], {
			sacked: { season: 2026, reason: "grave" },
			offers: [offerOf("shoal"), offerOf("breakwater")],
		});
		game.send("career.declineOffer", { offerId: "offer-breakwater" });
		const hired = managerOf(careerOf(game), "forge");
		expect(hired).toBeDefined();
		// Its new manager has a board at once, also after reopening.
		expect(careerOf(game).aiBoards.has("forge")).toBe(true);
		const back = reread(game.session().state).career;
		expect(back?.aiBoards).toEqual(careerOf(game).aiBoards);
		const facts = game.send("career.acceptOffer", { offerId: "offer-shoal" });
		expect(facts.some(({ type }) => type === "career.vacancyOpened")).toBe(
			false,
		);
		expect(managerOf(careerOf(game), "forge")).toEqual(hired);
		expect(careerOf(game).aiBoards.has("forge")).toBe(true);
		expect(careerOf(game).aiBoards.has("shoal")).toBe(false);
	});
});

describe("who takes the club", () => {
	it("the pool's manager of most reputation that reaches it, ties by id", () => {
		const career = careerOf(newCareer(["shoal"]));
		const best = [champion(2025)];
		const pool = [10, 9, 8].map((n) => idle(career, n, n === 8 ? [] : best));
		const next = handOver({
			...career,
			managers: [...career.managers, ...pool],
		});
		expect(managerOf(next.career, "shoal")).toMatchObject({
			id: "manager-9",
			since: 2026,
			records: best,
		});
	});

	it("never the one the club has just sacked, however good", () => {
		const career = careerOf(newCareer(["shoal"]));
		const dismissed = career.aiBoards.get("shoal")?.dismissed;
		const managers = career.managers.map((manager) =>
			manager.id === dismissed
				? { ...manager, records: [champion(2025)] }
				: manager,
		);
		const next = handOver({ ...career, managers });
		expect(managerOf(next.career, "shoal")?.id).not.toBe(dismissed);
		expect(next.career.aiBoards.get("shoal")).not.toHaveProperty("dismissed");
	});

	it("a new one of the club's own level when nobody reaches it", () => {
		// The strongest club of the league, and a pool that cannot reach it.
		const career = careerOf(newCareer());
		const teams = [...(career.season.season?.graph.teams.values() ?? [])];
		const top = teams.reduce((a, b) => (b.rank < a.rank ? b : a)).id;
		const poor = { ...champion(2025), level: 0, placement: 10, titles: [] };
		const managers = [
			...career.managers.filter(({ team }) => team !== top),
			idle(career, 50, [poor]),
		];
		const next = handOver({
			...career,
			team: top === "forge" ? "shoal" : career.team,
			managers,
		});
		const hired = managerOf(next.career, top);
		expect(managers.map(({ id }) => id)).not.toContain(hired?.id);
		expect(hired).toMatchObject({ since: 2026, records: [] });
		expect(hired && managerReputation(hired).seasons).toBe(0);
	});
});

describe("H2 the manager of the club the user takes", () => {
	it("goes to the pool, with its seasons", () => {
		const game = newCareer([], { offers: [offerOf("shoal")] });
		const before = managerOf(careerOf(game), "shoal");
		// It cannot take Forge's bench, which has a better candidate.
		change(game, {
			managers: [
				...careerOf(game).managers,
				idle(careerOf(game), 40, [champion(2025)]),
			],
		});
		const facts = game.send("career.acceptOffer", { offerId: "offer-shoal" });
		expect(facts).toContainEqual(
			expect.objectContaining({
				type: "career.managerLeft",
				team: "shoal",
				manager: before?.id,
				reason: "replaced",
			}),
		);
		expect(careerOf(game).managers).toContainEqual({ ...before, team: null });
		expect(managerOf(careerOf(game), "forge")?.id).toBe("manager-40");
	});
});

describe("H3 what a takeover leaves as it was", () => {
	it("keeps the club's verdicts, staff and content; the trust starts full", () => {
		const career = careerOf(newCareer(["shoal"]));
		const board = career.aiBoards.get("shoal");
		if (!board) throw new Error("no board");
		const next = handOver(career).career;
		const { managers: _, aiBoards, ...rest } = next;
		const { managers: __, aiBoards: ___, ...was } = career;
		expect(rest).toEqual(was);
		expect(aiBoards.get("shoal")).toEqual({
			previous: undefined,
			current: board.current,
			trust: 10000,
			reason: null,
		});
	});
});

describe("H4 a manager without a club", () => {
	const left = (year: number, over: object = {}) => {
		const career = careerOf(newCareer());
		const manager = { ...idle(career, 40), since: 2020, ...over };
		const { season } = career.season;
		if (!season) throw new Error("no season");
		const at = { ...career.season, season: { ...season, year } };
		return retireIdle({
			...career,
			season: at,
			managers: [...career.managers, manager],
		});
	};

	it("retires at its third preseason without one, and leaves the catalog", () => {
		// It closed 2025 with a club, so it left it in 2026.
		const records = [champion(2025)];
		for (const year of [2026, 2027, 2028])
			expect(left(year, { records }).facts).toEqual([]);
		const { career, facts } = left(2029, { records });
		expect(facts).toEqual([
			{ type: "career.managerLeft", manager: "manager-40", reason: "retired" },
		]);
		expect(
			careerFacts.schema.safeParse({ position: 0, ...facts[0] }).success,
		).toBe(true);
		expect(career.managers.map(({ id }) => id)).not.toContain("manager-40");
	});

	it("counts from its last bench, though it closed no season there", () => {
		const late = { records: [champion(2022)], since: 2026 };
		expect(left(2028, late).facts).toEqual([]);
		expect(left(2029, late).facts).toHaveLength(1);
	});

	it("does not retire if it is hired in the third", () => {
		const records = [champion(2025)];
		expect(left(2029, { records, team: "shoal" }).facts).toEqual([]);
	});

	it("never hands its id to a later one", () => {
		const { managers } = careerOf(newCareer());
		const gone = nextManagerIndex(managers, 2026);
		expect(nextManagerIndex(managers, 2029)).toBeGreaterThan(gone);
	});
});

describe("D1 the same takeovers, closing the app or not", () => {
	it("reopens between the vacancy and the hire without rehiring the sacked one", () => {
		const game = newCareer(["shoal"], { offers: [offerOf("shoal")] });
		const sacked = careerOf(game).aiBoards.get("shoal")?.dismissed;
		change(game, {
			managers: careerOf(game).managers.map((manager) =>
				manager.id === sacked
					? { ...manager, records: [champion(2025)] }
					: manager,
			),
		});
		const session = game.session();
		const checked = checkSavedCareer(
			parseCareer({
				content: careerContent(session.state),
				...saveCareer(session.state),
			}),
		);
		if (!checked) throw new Error("not a career this build writes");
		const back = readCareer(session.state.setup, checked, undefined, [
			{
				type: "career.managerLeft",
				position: 1,
				team: "shoal",
				manager: sacked,
				reason: "sacked",
			},
		]);
		expect(back.career?.aiBoards).toEqual(careerOf(game).aiBoards);
		const decline = () =>
			game.send("career.declineOffer", { offerId: "offer-shoal" });
		const facts = decline();
		const { managers } = careerOf(game);
		game.restore({ ...session, state: back });
		expect(decline()).toEqual(facts);
		expect(careerOf(game).managers).toEqual(managers);
		expect(managerOf(careerOf(game), "shoal")?.id).not.toBe(sacked);
	});

	it("heals a save from before the takeovers: the user's club has no AI manager", () => {
		const game = newCareer([], { team: "shoal" });
		const { state } = game.session();
		const stale = managerOf(careerOf(game), "shoal");
		const checked = checkSavedCareer(
			parseCareer({ content: careerContent(state), ...saveCareer(state) }),
		);
		if (!checked) throw new Error("not a career this build writes");
		const back = readCareer(state.setup, checked, undefined);
		expect(back.career?.managers).toContainEqual({ ...stale, team: null });
		game.restore({ ...game.session(), state: back });
		expect(hires(playDay(game))).toMatchObject([{ team: "forge" }]);
	});

	it("one manager per free club, none in two, and nothing left to do", async () => {
		const base = careerOf(newCareer());
		const clubs = [...(base.season.season?.graph.teams.keys() ?? [])];
		const club = fc.constantFrom(...clubs);
		await fc.assert(
			fc.property(
				club,
				fc.boolean(),
				fc.uniqueArray(club),
				fc.uniqueArray(club),
				(team, sacked, vacant, offering) => {
					const career: Career = {
						...base,
						team,
						sacked: sacked ? { season: 2026, reason: "grave" } : null,
						offers: offering
							.filter((id) => id !== team)
							.map((id) => offerOf(id)),
						managers: base.managers.map((manager) =>
							manager.team && vacant.includes(manager.team)
								? { ...manager, team: null }
								: manager,
						),
					};
					const next = handOver(career);
					expect(handOver(career)).toEqual(next);
					const managed = next.career.managers.flatMap(
						({ team }) => team ?? [],
					);
					expect(new Set(managed).size).toBe(managed.length);
					const waiting = clubs.filter((id) => !managed.includes(id));
					for (const id of waiting)
						expect(
							(id === team && !sacked) ||
								career.offers.some((offer) => offer.team === id),
						).toBe(true);
					if (!sacked) expect(managed).not.toContain(team);
					const again = handOver(next.career);
					expect(again.facts).toEqual([]);
					expect(again.career).toBe(next.career);
				},
			),
			{ numRuns: 60 },
		);
	});
});
