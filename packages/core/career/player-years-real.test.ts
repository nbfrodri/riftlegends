import { beforeAll, expect, it } from "vitest";
import { gamesOf } from "../competition/recorded-games";
import { playDay } from "../competition/season-day";
import {
	closedSeriesMatch,
	type SeriesRecord,
} from "../competition/season-records";
import { projectSchedule } from "../competition/season-views";
import { QueryRejection } from "../server/dispatcher";
import {
	assertYearsGolden,
	yearsGoldenCase,
} from "../test/player-years-golden";
import { careerOf, change, type MarketGame } from "./market.fixtures";
import { playYear, realMarket } from "./market-years.fixtures";

// The real players a year older (plan 16, §5; #1432): the golden of their
// first preseason, and the series of the seasons behind them (#1595).

const DAYS = 2;

it("makes the real players a year older as its golden says (E11)", () => {
	assertYearsGolden(yearsGoldenCase.facts());
}, 60_000);

/** The records of the season's next `DAYS` days with series, really played. */
function playDays(game: MarketGame): readonly SeriesRecord[] {
	const running = () => {
		const { season: session } = careerOf(game);
		if (!session.season) throw new Error("no season");
		return { session, season: session.season };
	};
	const before = running().season.records;
	for (let days = 0; days < DAYS; days++) {
		const day = projectSchedule(running().season).find(
			({ status }) => status !== "played",
		)?.day;
		if (day === undefined) throw new Error("the season ended");
		// The market's days before it, which leave every club its five.
		playYear(game, () => {}, day - 1);
		const { session, season } = running();
		// Nobody waits for the user's series.
		const now = { ...session, season: { ...season, humanTeam: undefined } };
		const played = playDay(now, { day });
		if (!played.ok) throw new Error(JSON.stringify(played.error));
		change(game, { season: played.state });
	}
	return [...running().season.records.values()].filter(
		({ id }) => !before.has(id),
	);
}

const seasons: (readonly SeriesRecord[])[] = [];
let game: MarketGame;

beforeAll(() => {
	game = realMarket(7);
	for (let year = 0; year < 2; year++) {
		seasons.push(playDays(game));
		playYear(game);
		game.send("career.nextSeason", {});
	}
}, 180_000);

/** The series of `records` that opened now are not the ones played. */
const wrong = (records: readonly SeriesRecord[]) =>
	records.flatMap((record) => {
		const { content } = careerOf(game);
		const facts = record.games.flatMap((_, at) => {
			const view = closedSeriesMatch(content, record, { game: at + 1 });
			return view instanceof QueryRejection ? [] : view.facts;
		});
		return JSON.stringify(gamesOf(facts as never)) ===
			JSON.stringify(record.games)
			? []
			: [record.id];
	});

it.each([
	["first", 0],
	["second", 1],
])(
	"replays the series of the %s season after two preseasons",
	(_, index) => {
		const records = seasons[index] ?? [];
		expect(records.length).toBeGreaterThan(3);
		expect(wrong(records)).toEqual([]);
	},
	120_000,
);

it("needs what each record keeps of its players from the second season on", () => {
	const [first = [], second = []] = seasons;
	const { starters: _, ...bare } = second[0] ?? {};
	expect(first[0]).not.toHaveProperty("starters");
	expect(second[0]).toHaveProperty("starters");
	expect(wrong([bare as SeriesRecord])).toHaveLength(1);
}, 60_000);
