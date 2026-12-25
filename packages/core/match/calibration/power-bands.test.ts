import { expect, it } from "vitest";
import { type PowerCurve, powerBandRows } from "./power-curves";

// The rows of K15 in the calibration report (#2005), on curves built by hand.
const curve = (over: Partial<PowerCurve> = {}): PowerCurve => ({
	winRate: 50,
	minutes: { own: 30, rival: 33 },
	unconverted: { games: 400, faded: 40, unfaded: 46 },
	...over,
});
const curves = (over: Partial<PowerCurve> = {}) => ({
	"early against mid": curve(over),
	"mid against late": curve(over),
	"early against late": curve(over),
});
const failing = (over: Partial<PowerCurve>) =>
	powerBandRows(curves(over))
		.filter(({ holds }) => !holds)
		.map(({ band }) => band);

it("reports the three pairings, the length of the wins and the cost of the fade", () => {
	expect(powerBandRows(curves())).toEqual([
		{
			band: "K15 early against mid, wins of the first, %",
			measured: "50.00",
			limit: "45 to 55",
			holds: true,
		},
		{
			band: "K15 early against mid, cost of the fade, pp",
			measured: "6.00",
			limit: "at least 5",
			holds: true,
		},
		{
			band: "K15 mid against late, wins of the first, %",
			measured: "50.00",
			limit: "45 to 55",
			holds: true,
		},
		{
			band: "K15 early against late, wins of the first, %",
			measured: "50.00",
			limit: "45 to 55",
			holds: true,
		},
		{
			band: "K15 early against late, cost of the fade, pp",
			measured: "6.00",
			limit: "at least 5",
			holds: true,
		},
		{
			band: "K15 early against late, minutes between the median wins",
			measured: "3.00",
			limit: "at least 2",
			holds: true,
		},
	]);
});

it.each([
	[45, 0],
	[44.99, 3],
	[55, 0],
	[55.01, 3],
])("a pairing at %f %% leaves %i rows out", (winRate, out) => {
	expect(failing({ winRate })).toHaveLength(out);
});

it("a shorter gap or a cheaper fade is out", () => {
	expect(failing({ minutes: { own: 30, rival: 31.9 } })).toEqual([
		"K15 early against late, minutes between the median wins",
	]);
	expect(
		failing({ unconverted: { games: 400, faded: 40, unfaded: 44.9 } }),
	).toEqual([
		"K15 early against mid, cost of the fade, pp",
		"K15 early against late, cost of the fade, pp",
	]);
});
