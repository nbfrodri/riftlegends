import { describe, expect, it } from "vitest";
import { boardCareer } from "./ai-boards.fixtures";
import type { Career } from "./career";
import { careerCore, forgeAt } from "./career.fixtures";
import { type ManagerRow, managerTrajectory } from "./manager-history";
import { managerNews } from "./manager-news";
import { projectFacts } from "./projections";

// Plan 52, V3 (#1762): Inicio tells who was sacked and who took over in the
// user's league or at a club they managed, until they play again.

type Moved = Exclude<ManagerRow, { kind: "season" }>;

function newCareer() {
	const game = careerCore({ fictional: forgeAt() });
	game.send("career.create", { team: "forge", content: "fictional", seed: 7 });
	const { career } = game.session().state;
	if (!career) throw new Error("no career");
	return career;
}
const career = newCareer();
const managerOf = (team: string) => {
	const found = career.managers.find((manager) => manager.team === team);
	if (!found) throw new Error(`no manager of ${team}`);
	return found;
};
const old = managerOf("shoal");
const fresh = managerOf("breakwater");
const who = ({ id, nick }: typeof old) => ({ id, nick });

let position = 10;
const row = (over: Partial<Moved>): Moved => ({
	kind: "left",
	position: position++,
	year: 2026,
	day: 40,
	team: "shoal",
	manager: old.id,
	reason: "sacked",
	...over,
});
const hired = (over: Partial<Moved> = {}) =>
	row({ kind: "hired", manager: fresh.id, reason: null, ...over });

/** The career once the user's team has played a series on `day`. */
function playedOn(day: number): Career {
	const { season } = career.season;
	if (!season) throw new Error("no season");
	const record = { day, teams: ["forge", "shoal"] };
	return {
		...career,
		season: {
			...career.season,
			season: {
				...season,
				records: new Map([["own", record]]) as never,
			},
		},
	};
}

/** Another league for `team`, which leaves the user's. */
function elsewhere(team: string): Career {
	const { season } = career.season;
	const info = season?.graph.teams.get(team);
	if (!season || !info) throw new Error("no season");
	const teams = new Map(season.graph.teams);
	teams.set(team, { ...info, competition: "other" });
	return {
		...career,
		season: {
			...career.season,
			season: { ...season, graph: { ...season.graph, teams } },
		},
	};
}

describe("the managers' news of Inicio (V3)", () => {
	it("tells a sacking and the takeover of a club of the league as one", () => {
		expect(managerNews(career, [row({}), hired()], ["forge"])).toEqual([
			{
				team: "shoal",
				former: false,
				sacked: who(old),
				hired: who(fresh),
			},
		]);
	});

	it("tells a sacking alone while the bench is vacant", () => {
		const [news] = managerNews(career, [row({})], ["forge"]);
		expect(news).toMatchObject({ sacked: who(old), hired: null });
	});

	it("puts the club that changed last first", () => {
		const rows = [
			row({ team: "breakwater", manager: fresh.id, day: 30 }),
			row({ day: 41 }),
			hired({ day: 55 }),
		];
		expect(
			managerNews(career, rows, ["forge"]).map(({ team }) => team),
		).toEqual(["shoal", "breakwater"]);
	});

	it("leaves other leagues out, but for a club the user managed", () => {
		const away = elsewhere("shoal");
		expect(managerNews(away, [hired()], ["forge"])).toEqual([]);
		expect(managerNews(away, [hired()], ["shoal", "forge"])).toMatchObject([
			{ team: "shoal", former: true, sacked: null, hired: who(fresh) },
		]);
	});

	it("says nothing of the manager the user replaced, nor of the club they hold", () => {
		const rows = [
			row({ reason: "replaced" }),
			row({ team: "forge" }),
			hired({ team: "forge" }),
		];
		expect(managerNews(career, rows, ["shoal", "forge"])).toEqual([]);
	});

	it("lasts until the user's next series, and ends with the season", () => {
		expect(managerNews(playedOn(40), [row({})], ["forge"])).toHaveLength(1);
		expect(managerNews(playedOn(41), [row({})], ["forge"])).toEqual([]);
		expect(managerNews(career, [row({ year: 2025 })], ["forge"])).toEqual([]);
	});

	it("tells a sacked user who took their club, however much it plays since", () => {
		const sacked: Career = {
			...playedOn(90),
			sacked: { season: 2026, reason: "grave" },
			waitingSince: 40,
		};
		const rows = [row({ day: 20 }), hired({ team: "forge", day: 40 })];
		expect(managerNews(sacked, rows, ["forge"])).toMatchObject([
			{ team: "forge", former: true, hired: who(fresh) },
		]);
	});
});

// The same from a board that really sacks: nothing here writes a fact.
describe("a club of the league that sacks its manager (#1604, #1761)", () => {
	const played = (scenario: "vacancy" | "open vacancy") => {
		const { game, facts } = boardCareer(scenario);
		const { career: now } = game.session().state;
		const left = facts.find(({ type }) => type === "career.managerLeft");
		if (!now || !left) throw new Error("nobody was sacked");
		const { rows } = projectFacts(null, facts);
		const manager = now.managers.find(({ id }) => id === left.manager);
		if (!manager) throw new Error("the sacked manager is gone");
		return {
			now,
			manager,
			news: managerNews(now, rows.managers, ["shoal"]),
			stints: managerTrajectory(manager, now.managers, rows).stints,
		};
	};

	it("is told with who takes over, and ends the sacked one's stretch", () => {
		const { now, manager, news, stints } = played("vacancy");
		const next = now.managers.find(({ team }) => team === "forge");
		if (!next) throw new Error("nobody took over");
		expect(news).toEqual([
			{ team: "forge", former: false, sacked: who(manager), hired: who(next) },
		]);
		expect(stints.map(({ year, team }) => [year, team])).toEqual([
			[2026, "forge"],
			[2027, "forge"],
		]);
		const [first, last] = stints;
		expect(first).toMatchObject({ to: null, sacked: null });
		expect(last?.sacked).toEqual({ reason: "sacked" });
		expect(last?.to).toBeGreaterThan(0);
		expect(last?.results.length).toBeGreaterThan(0);
	});

	it("is told alone while its vacancy waits for the user", () => {
		const { manager, news } = played("open vacancy");
		expect(news).toEqual([
			{ team: "forge", former: false, sacked: who(manager), hired: null },
		]);
	});
});
