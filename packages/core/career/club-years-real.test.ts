import { marketOutlook } from "@rift-legends/contracts";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import clubYears from "../content/real/club-years.json";
import { careerCore, reread } from "./career.fixtures";
import { REAL_YEARS_CAP } from "./club-years";
import {
	careerOf,
	change,
	contractIn,
	type MarketGame,
	marketOf,
} from "./market.fixtures";
import { everyone, playerIn, situationOf } from "./market-people";
import { ask } from "./request-wishes";
import { saveCareer } from "./saved-career";

// The real years at a club in a career with the packaged content (plan 17,
// #2052). Creates one: slow group.

const FAKER = "Faker";
const game: MarketGame = careerCore({}, { userAnswersPlayers: true });
let opened: ReturnType<MarketGame["session"]>;
beforeAll(() => {
	game.send("career.create", { team: "G2 Esports", content: "real", seed: 7 });
	opened = game.session();
});
beforeEach(() => game.restore(opened));

const yearsAtClub = (id: string) => {
	const state = marketOf(game);
	const player = playerIn(state, id as never);
	if (!player) throw new Error(`nobody is ${id}`);
	return situationOf(state, player, "G2 Esports", 0).current?.yearsAtClub;
};
const outlookOf = (player: string) =>
	marketOutlook.parse(game.query("market.outlook", { player }));
const loyaltyOf = (player: string) =>
	outlookOf(player).reasons.find(({ factor }) => factor === "loyalty")?.effect;
const people = () => everyone(marketOf(game).season);
const known = new Map(clubYears.map((row) => [`${row.id} ${row.team}`, row]));
describe("on the first day", () => {
	it("a veteran is tied to his club, up to the cap, and the screen says it all", () => {
		expect(yearsAtClub(FAKER)).toBe(REAL_YEARS_CAP);
		expect(outlookOf(FAKER).now).toMatchObject({
			seasons: 13,
			countedSeasons: REAL_YEARS_CAP,
		});
		expect(loyaltyOf(FAKER)).toBe(-3);
	});

	it("whoever has no years on record at his club is as a newcomer", () => {
		const without = people().filter(
			({ id, team }) =>
				team !== null &&
				contractIn(game, id) !== undefined &&
				!known.has(`${id} ${team}`),
		);
		expect(without.length).toBeGreaterThan(0);
		for (const { id } of without)
			expect([id, yearsAtClub(id)]).toEqual([id, 0]);
	});

	it("nobody asks to leave because of them, whichever club the user manages (R3)", () => {
		const leavers = () =>
			[...marketOf(game).season.graph.teams.keys()].flatMap((team) => {
				change(game, { team });
				return ask(marketOf(game), { benched: () => false })
					.facts.filter(({ kind }) => kind === "leave")
					.map(({ player }) => player);
			});
		const now = leavers();
		// Without real years: the ones of a set that has none.
		change(game, { set: "fictional" });
		expect(yearsAtClub(FAKER)).toBe(0);
		expect(now).toEqual(leavers());
		expect(now.length).toBeLessThan(2);
	});
});

it("a change of club starts from zero, and the seasons of the career add up", () => {
	const { market, season } = careerOf(game);
	const year = marketOf(game).season.year;
	if (!season.season) throw new Error("no season");
	change(game, {
		season: { ...season, season: { ...season.season, year: year + 2 } },
	});
	expect(yearsAtClub(FAKER)).toBe(REAL_YEARS_CAP + 2);
	expect(outlookOf(FAKER).now?.seasons).toBe(15);
	change(game, {
		market: { ...market, joined: { [FAKER]: year + 1 } as never },
	});
	expect(yearsAtClub(FAKER)).toBe(1);
	expect(outlookOf(FAKER).now?.seasons).toBe(1);
});

it("the career keeps nothing of them: read back, it has them and saves the same", () => {
	const saved = saveCareer(opened.state);
	const again = reread(opened.state);
	expect(saveCareer(again)).toEqual(saved);
	game.restore({ ...opened, state: again });
	expect(outlookOf(FAKER).now).toMatchObject({
		seasons: 13,
		countedSeasons: REAL_YEARS_CAP,
	});
});
