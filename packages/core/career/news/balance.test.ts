import { describe, expect, it } from "vitest";
import { seasonWindows } from "../market-calendar";
import { weekOf } from "../weeks";
import {
	closing,
	fileOf,
	inPositions,
	LEAGUE,
	moved,
	newsOf,
	opening,
	over,
	YEAR,
} from "./news.fixtures";

// Plan 22 (#2081), N1 to N3: what a window leaves in a league, as it closes.

const { season } = over.season;
if (!season) throw new Error("no season");
const windows = seasonWindows(season).filter(({ league }) => league === LEAGUE);
const [offseason, later] = windows;
if (!offseason || !later) throw new Error("no windows");

const reached = (day: number) => ({ type: "career.dayReached", day });
/** What the week of `day` tells of the market once `told` happened. */
const balances = (told: readonly object[], day: number) =>
	(
		newsOf(over, fileOf(inPositions([...opening, ...told, closing] as never)), {
			year: YEAR,
			week: weekOf(YEAR, day),
		})?.items ?? []
	).filter((item) => item.class === "balance");

const { openDay, closeDay } = later;
const market = [
	reached(openDay - 1),
	// Of the days before the window, so not of it.
	moved("early", { day: openDay - 1, fee: 9_000 }),
	moved("a", { day: openDay, to: "breakwater", fee: 300 }),
	moved("b", { day: openDay, to: "forge", fee: 400 }),
	moved("c", { day: closeDay, to: "breakwater", fee: 200 }),
	moved("d", { day: closeDay, from: null, to: "sunspoke" }),
	reached(closeDay),
];

describe("the balance of a window that closes", () => {
	it("tells who spent most and the dearest signing of all of it (N1)", () => {
		expect(weekOf(YEAR, closeDay)).toBeGreaterThan(weekOf(YEAR, openDay));
		const [balance, ...others] = balances(market, closeDay);
		expect(others).toEqual([]);
		expect(balance).toMatchObject({
			template: "balance",
			day: closeDay,
			importance: 1,
			values: {
				...{ competition: LEAGUE, club: "breakwater", spent: 500 },
				...{ player: "b", rival: "forge", fee: 400 },
			},
			link: { to: "competition", competition: LEAGUE },
			figure: {
				...{ kind: "table", unit: "spent" },
				rows: [
					{ club: "breakwater", place: 1, value: 500, own: false },
					{ club: "forge", place: 2, value: 400, own: true },
				],
			},
		});
	});

	it("is told only the week it closes, and not without a fee paid", () => {
		expect(balances(market, openDay)).toEqual([]);
		const free = market.map((fact) => ({ ...fact, fee: 0 }));
		expect(balances(free, closeDay)).toEqual([]);
		expect(balances([reached(closeDay)], closeDay)).toEqual([]);
	});

	it("counts the offseason from its opening, the year before", () => {
		const paid = [
			reached(offseason.openDay),
			moved("a", { day: offseason.openDay, to: "forge", fee: 700 }),
			reached(offseason.closeDay),
		];
		expect(balances(paid, offseason.closeDay)[0]?.values).toMatchObject({
			...{ club: "forge", spent: 700, fee: 700 },
		});
	});
});
