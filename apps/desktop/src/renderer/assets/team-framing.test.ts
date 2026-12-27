import {
	type PhotoHead,
	realPhotosSchema,
} from "@rift-legends/contracts/real-photos";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import raw from "../../../../../packages/core/content/real/photos.json";
import { outline, standing, type TeamMate } from "./team-framing";

// #1723: the champions together, as in a photo of the team. Heads and hair are
// measured (#2066), so what is covered can be told without the photos.

const { photos } = realPhotosSchema.parse(raw);
const heads = photos.flatMap(({ head }) => (head ? [head] : []));
/** The widest and the tallest hair, and the photos with the least body. */
const EXTREMES = [
	"Carzzy",
	"Gryffinn",
	"Strensh",
	"Shiku",
	"Xyno",
	"Rooster",
	"Labrov",
];
const extremes = photos.flatMap(({ player, head }) =>
	head && EXTREMES.some((name) => player.startsWith(name)) ? [head] : [],
);

type Area = readonly [width: number, height: number];
/** The cover at 1280×720, 1366×768 and 1920×1080, and beside a big crest. */
const AREAS: Area[] = [
	[626, 280],
	[626, 330],
	[700, 390],
	[1010, 640],
];
/** The best one in front, the next ones behind on each side. */
const FRONT = [0.9, 1, 1.24, 1, 0.9];

const NEAR = 0.001;

function expectTeam(team: readonly TeamMate[], [width, height]: Area) {
	const placed = standing(team, [width, height]);
	expect(placed).toHaveLength(team.length);
	for (const [at, { left, head, chin, body }] of placed.entries()) {
		// The whole head is inside, hair included.
		expect(left).toBeGreaterThanOrEqual(-NEAR);
		expect(left + head[0]).toBeLessThanOrEqual(width + NEAR);
		expect(chin + head[1]).toBeLessThanOrEqual(height + NEAR);
		// Under the chin the person goes on to the edge: nobody floats.
		expect(chin).toBeGreaterThanOrEqual(-NEAR);
		expect(body).toBeGreaterThanOrEqual(chin - NEAR);
		const next = placed[at + 1];
		if (!next) continue;
		// Heads never share a column, so a head covers no other.
		expect(left + head[0]).toBeLessThan(next.left);
		// The shoulders of who is in front start under the chin behind.
		const [back, front] =
			(team[at]?.near ?? 0) <= (team[at + 1]?.near ?? 0)
				? [placed[at], next]
				: [next, placed[at]];
		if (!back || !front) continue;
		expect(front.chin - 0.15 * front.head[1]).toBeLessThanOrEqual(
			back.chin + NEAR,
		);
	}
	return placed;
}

const mates = (list: readonly (PhotoHead | undefined)[], near = FRONT) =>
	list.map((head, at): TeamMate => ({ head, near: near[at] ?? 1 }));

describe("the champions together", () => {
	test("the hardest photos cover nobody, in any order", () => {
		expect(extremes.length).toBeGreaterThanOrEqual(5);
		for (const area of AREAS)
			for (let first = 0; first < extremes.length; first++)
				expectTeam(
					mates(FRONT.map((_, at) => extremes[(first + at) % extremes.length])),
					area,
				);
	});

	test("the real photos cover nobody", () => {
		for (const area of AREAS)
			for (let at = 0; at + 5 <= heads.length; at++)
				expectTeam(mates(heads.slice(at, at + 5)), area);
	});

	test("any one to five, with or without a photo, in any place", async () => {
		const mate = fc.record({
			head: fc.option(fc.constantFrom(...heads), { nil: undefined }),
			near: fc.double({ min: 0.8, max: 1.3, noNaN: true }),
		});
		const area = fc.tuple(
			fc.integer({ min: 180, max: 1400 }),
			fc.integer({ min: 120, max: 900 }),
		);
		await fc.assert(
			fc.property(
				fc.array(mate, { minLength: 1, maxLength: 5 }),
				area,
				(team, area) => {
					expectTeam(team, area);
				},
			),
		);
	});

	test("the nearest one has the biggest head", () => {
		const [head] = heads;
		const placed = expectTeam(
			mates([head, head, head, head, head]),
			[626, 330],
		);
		const tall = placed.map(({ head }) => head[1]);
		expect(tall[2]).toBe(Math.max(...tall));
		// And stands in the middle of five alike.
		const middle = (placed[2]?.left ?? 0) + (placed[2]?.head[0] ?? 0) / 2;
		expect(middle).toBeCloseTo(313);
	});

	test("one alone stands in the middle", () => {
		const [one] = expectTeam(mates([undefined], [1]), [400, 300]);
		expect((one?.left ?? 0) + (one?.head[0] ?? 0) / 2).toBeCloseTo(200);
	});

	test("nobody is no team", () => {
		expect(standing([], [626, 330])).toEqual([]);
	});
});

describe("the outline of someone in the photo", () => {
	/** The corners of `polygon(…)`, in pixels of the photo. */
	const corners = (path: string) =>
		[...path.matchAll(/(-?[\d.]+)px (-?[\d.]+)px/g)].map(
			([, x, y]) => [Number(x), Number(y)] as const,
		);

	test("rounds the cut sleeves without touching a head or its hair", () => {
		const size = 100;
		for (const head of heads) {
			const [left, top, width, height] = head.box;
			const scale = size / height;
			const floor = (top + height) * scale + size / 2;
			const points = corners(outline(head, size, floor));
			const highest = (top + height) * scale;
			// Beside the head, the outline is outside of it.
			for (const [x, y] of points)
				if (y < highest)
					expect(
						x <= left * scale + 0.1 || x >= (left + width) * scale - 0.1,
					).toBe(true);
			// It leaves the edge over the floor, and gets back to it.
			expect(points.some(([x, y]) => x === 0 && y >= floor - 0.1)).toBe(true);
			expect(points.length).toBeGreaterThan(8);
		}
	});
});
