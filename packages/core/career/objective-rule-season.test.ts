import { beforeAll, describe, expect, it } from "vitest";
import {
	careerCore,
	type Fact,
	forgeAt,
	playToTheEnd,
	reread,
} from "./career.fixtures";
import { clubObjectives } from "./club-objectives";
import { BY_PLACE, BY_QUARTER, type ObjectiveRule } from "./objective-rules";
import { boardObjectives } from "./objectives";
import { careerOf, change, type Game } from "./prestige.fixtures";

// #2236: a season keeps the rule its boards started with, also in a career
// saved before the rule by place; its next season is the first to ask by it.

const USER = "shoal";
/** Shoal wins every series, so its verdict is a title. */
const winning = forgeAt(0, (team) => (team === USER ? 100 : 0));

/** What every board of the season asks for, and what `rule` asks for. */
const asked = (game: Game) => {
	const { career, season } = careerOf(game);
	const objectivesOf = clubObjectives(season, career);
	return [...season.graph.teams.keys()].map((team) => objectivesOf(team));
};
const askedBy = (game: Game, rule: ObjectiveRule) => {
	const { season } = careerOf(game);
	const teams = [...season.graph.teams.values()];
	return teams.map(({ id }) =>
		boardObjectives({ competitions: season.formats, teams }, id, rule),
	);
};

/** A career as it was saved before #2236, in its first season. */
function savedBefore() {
	const game = careerCore({ fictional: winning });
	const facts = game.send("career.create", {
		team: USER,
		content: "fictional",
		seed: 7,
	}) as Fact[];
	const session = game.session();
	const { askedByPlaceSince: _, ...career } = careerOf(game).career;
	game.restore({ ...session, state: { ...session.state, career } });
	const { season } = careerOf(game);
	const teams = [...season.graph.teams.values()];
	change(game, {
		objectives: boardObjectives(
			{ competitions: season.formats, teams },
			USER,
			BY_QUARTER,
		).objectives,
	});
	return { game, facts };
}

describe("the rule a season's boards ask by (#2236)", () => {
	let saved: ReturnType<typeof savedBefore>;
	beforeAll(() => {
		saved = savedBefore();
	});

	it("is the one by place from the first season of a new career", () => {
		const game = careerCore({ fictional: forgeAt(0) });
		game.send("career.create", { team: USER, content: "fictional", seed: 7 });
		expect(asked(game)).toEqual(askedBy(game, BY_PLACE));
		expect(careerOf(game).career.askedByPlaceSince).toBe(2026);
	});

	it("stays by quarters in the season a saved career is in, and changes in the next", () => {
		const { game, facts } = saved;
		expect(asked(game)).toEqual(askedBy(game, BY_QUARTER));
		expect(asked(game)).not.toEqual(askedBy(game, BY_PLACE));
		const { state } = game.session();
		const back = reread(state, facts).career;
		expect(back?.objectives).toEqual(state.career?.objectives);
		expect(back?.askedByPlaceSince).toBeUndefined();
		expect(back?.aiBoards).toEqual(state.career?.aiBoards);

		facts.push(...(playToTheEnd(game, USER) as Fact[]));
		facts.push(...(game.send("career.nextSeason", {}) as Fact[]));
		const { career, season } = careerOf(game);
		expect(career.askedByPlaceSince).toBe(2027);
		const old = { ...season, year: 2026 };
		const now = clubObjectives(season, career)(USER).objectives;
		expect(career.objectives).toEqual(now);
		// The closed season is still read by the rule it was played with.
		const quarter = clubObjectives(old, {
			finances: career.finances,
			objectiveChanges: [],
		});
		for (const team of season.graph.teams.keys())
			expect(clubObjectives(old, career)(team)).toEqual(quarter(team));
		const again = reread(game.session().state, facts).career;
		expect(again?.askedByPlaceSince).toBe(2027);
		expect(again?.aiBoards).toEqual(career.aiBoards);
		expect(again?.finances).toEqual(career.finances);
	});

	it("grades the last season of a career saved without grades, and moves no verdict", () => {
		const { game, facts } = saved;
		const { state } = game.session();
		const { career } = careerOf(game);
		const live = career.history.at(-1);
		expect(live?.objectives).toMatchObject([{ met: true, grade: "champion" }]);
		const plain = career.history.map((season) => ({
			...season,
			objectives: season.objectives.map(({ id, met }) => ({ id, met })),
		}));
		// Forged once: a season as its facts say it, and one they contradict.
		const read = (history: typeof career.history) =>
			reread({ ...state, career: { ...career, history } }, facts).career
				?.history;
		expect(read(plain)).toEqual(career.history);
		const flipped = plain.map((season) => ({
			...season,
			objectives: season.objectives.map((own) => ({ ...own, met: !own.met })),
		}));
		expect(read(flipped)).toEqual(flipped);
	});
});
