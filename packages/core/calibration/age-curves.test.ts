import { AGE_GROUPS, PLAYER_ATTRIBUTES } from "@rift-legends/contracts";
import { beforeAll, expect, it } from "vitest";
import { loadRealContent } from "../content/real";
import { ceilDiv } from "../math/int";
import { agePeak, developmentAge, roleMedianAges } from "../players/age";
import { type Development, developPlayer } from "../players/development";

// Plan 16 §2 (#1435). Each observation is one player after one preseason.
interface Means {
	age: number;
	mechanics: number;
	reading: number;
	veterancy: number;
	level: number;
	change: number;
}

const ages: Means[] = [];
const finalAttributes: number[] = [];

type State = Pick<Development, "attributes" | "level" | "remainders">;
type Totals = Map<number, Omit<Means, "level"> & { count: number }>;

function record(
	totals: Totals,
	age: number,
	before: State,
	state: Development,
) {
	const row = totals.get(age) ?? {
		age,
		count: 0,
		mechanics: 0,
		reading: 0,
		veterancy: 0,
		change: 0,
	};
	row.count++;
	row.change += state.level - before.level;
	for (const group of ["mechanics", "reading", "veterancy"] as const) {
		for (const key of AGE_GROUPS[group])
			row[group] += state.attributes[key] - before.attributes[key];
	}
	totals.set(age, row);
}

const years = 10;
const seeds = 20;

beforeAll(() => {
	const { draft, match, season } = loadRealContent();
	const attributes = new Map(match.players.map((p) => [p.id, p.attributes]));
	// Plan 16 §3 baseline. Each following January 15 adds one whole year.
	const reference = `${season}-01-15`;
	const medians = roleMedianAges(draft.players, reference);
	const totals: Totals = new Map();
	for (const player of draft.players) {
		const initial = attributes.get(player.id);
		if (!initial) throw new Error(`Missing attributes for ${player.id}`);
		const start = developmentAge(player, reference, medians).age;
		for (let seed = 1; seed <= seeds; seed++) {
			const peak = agePeak(seed, player.id);
			let state: State = {
				attributes: initial,
				level: player.level,
				remainders: {},
			};
			for (let year = 1; year <= years; year++) {
				const age = start + year;
				const next = developPlayer({
					...state,
					age,
					peak,
					role: player.role,
					trained: 0,
				});
				record(totals, age, state, next);
				state = next;
			}
			for (const key of PLAYER_ATTRIBUTES)
				finalAttributes.push(state.attributes[key]);
		}
	}
	// Accumulate paired changes in age order so roster turnover cannot move the peaks.
	for (const row of [...totals.values()].sort((a, b) => a.age - b.age)) {
		const previous = ages.at(-1);
		const change = row.change / row.count;
		const cumulative = (group: "mechanics" | "reading" | "veterancy") =>
			(previous?.[group] ?? 0) +
			row[group] / (row.count * AGE_GROUPS[group].length);
		ages.push({
			age: row.age,
			level: (previous?.level ?? 0) + change,
			change,
			mechanics: cumulative("mechanics"),
			reading: cumulative("reading"),
			veterancy: cumulative("veterancy"),
		});
	}
	expect(finalAttributes).toHaveLength(
		draft.players.length * seeds * PLAYER_ATTRIBUTES.length,
	);
});

function peak(metric: "mechanics" | "reading" | "level") {
	return ages.reduce((best, row) => (row[metric] > best[metric] ? row : best));
}

function at(age: number) {
	const row = ages.find((row) => row.age === age);
	if (!row) throw new Error(`Missing age ${age}`);
	return row;
}

function inBand(value: number, low: number, high: number, label?: string) {
	expect.soft(value, label).toBeGreaterThanOrEqual(low);
	expect.soft(value, label).toBeLessThanOrEqual(high);
}

it("A1: mechanics peak at 20–24", () => {
	inBand(peak("mechanics").age, 20, 24);
});

it("A2: reading peaks at 24–29", () => {
	inBand(peak("reading").age, 24, 29);
});

it("A3: veterancy does not fall before 31", () => {
	for (const [index, row] of ages.entries()) {
		const previous = ages[index - 1];
		if (row.age < 31) {
			expect
				.soft(row.veterancy, `age ${row.age}`)
				.toBeGreaterThanOrEqual(previous?.veterancy ?? 0);
		}
	}
});

it("A4: level peaks at 23–26 and drops 1–5 points at ages 28–30", () => {
	const best = peak("level");
	inBand(best.age, 23, 26);
	for (const age of [28, 29, 30])
		inBand(best.level - at(age).level, 1, 5, `age ${age}`);
});

it("A5: mean annual level change at 19 and 29", () => {
	inBand(at(19).change, 1, 4);
	inBand(at(29).change, -3, -0.5);
});

it("A6: after ten years attributes stay below 100 and P99 at most 97", () => {
	finalAttributes.sort((a, b) => a - b);
	expect.soft(finalAttributes.at(-1)).toBeLessThanOrEqual(99);
	expect
		.soft(finalAttributes[ceilDiv(finalAttributes.length * 99, 100) - 1])
		.toBeLessThanOrEqual(97);
});
