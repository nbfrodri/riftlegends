import type { BracketView } from "@rift-legends/contracts";
import { expect, test } from "vitest";
import {
	CARD_H,
	CARD_W,
	HEADER_H,
	layoutBracket,
} from "../src/renderer/competition/bracket/bracket-layout";

type Match = BracketView["matches"][number];
type Slot = Match["from"][number];

const seed = (rank: number): Slot => ({ kind: "seed", rank });
const winner = (match: string): Slot => ({ kind: "winner", match });
const loser = (match: string): Slot => ({ kind: "loser", match });

const played = (
	id: string,
	side: Match["side"],
	round: number,
	from: [Slot, Slot],
): Match => ({
	id,
	side,
	round,
	bestOf: 3,
	teamA: `${id}-a`,
	teamB: `${id}-b`,
	priority: null,
	status: "done",
	winner: `${id}-a`,
	loser: `${id}-b`,
	from,
	series: `series-${id}`,
	score: [2, 0],
});

/** A GSL group of First Stand: double elimination without a grand final, played out. */
const gsl: BracketView = {
	matches: [
		played("U1-1", "upper", 1, [seed(1), seed(4)]),
		played("U1-2", "upper", 1, [seed(2), seed(3)]),
		played("U2-1", "upper", 2, [winner("U1-1"), winner("U1-2")]),
		played("L1-1", "lower", 1, [loser("U1-1"), loser("U1-2")]),
		played("L2-1", "lower", 2, [winner("L1-1"), loser("U2-1")]),
	],
	champion: "U2-1-a",
	losses: {},
};

/** A four-team single elimination, played out. */
const knockout: BracketView = {
	matches: [
		played("U1-1", "upper", 1, [seed(1), seed(4)]),
		played("U1-2", "upper", 1, [seed(2), seed(3)]),
		played("U2-1", "upper", 2, [winner("U1-1"), winner("U1-2")]),
	],
	champion: "U2-1-a",
	losses: {},
};

interface Box {
	name: string;
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Every card and the champion box, each with the header above it. */
function boxes(bracket: BracketView, decides: boolean): Box[] {
	const layout = layoutBracket(bracket, { decides });
	const cards = layout.placed.map(({ match, x, y }) => ({
		name: match.id,
		x,
		y,
		w: CARD_W,
		h: CARD_H,
	}));
	const headers = layout.headers.map(({ match, x, y }) => ({
		name: `header ${match.side} ${match.round}`,
		x,
		y,
		w: CARD_W,
		h: HEADER_H,
	}));
	const champion = layout.champion
		? [
				{
					name: "champion",
					x: layout.champion.x,
					y: layout.champion.y - HEADER_H,
					w: CARD_W,
					h: HEADER_H + CARD_H,
				},
			]
		: [];
	return [...cards, ...headers, ...champion];
}

const overlap = (a: Box, b: Box) =>
	a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test.each([
	["a group stage", false],
	["the stage that decides the competition", true],
])("without a grand final no box overlaps another, in %s", (_, decides) => {
	const all = boxes(gsl, decides);
	for (const [i, a] of all.entries())
		for (const b of all.slice(i + 1))
			expect(overlap(a, b), `${a.name} and ${b.name}`).toBe(false);
});

test("a stage that does not decide the competition has no champion box", () => {
	expect(layoutBracket(gsl, { decides: false }).champion).toBeNull();
	expect(layoutBracket(knockout, { decides: false }).champion).toBeNull();
});

test("the champion sits in its own column right of the final, level with it", () => {
	const layout = layoutBracket(knockout, { decides: true });
	const final = layout.placed.find(({ match }) => match.id === "U2-1");
	expect(layout.champion).toEqual({
		x: (final?.x ?? 0) + CARD_W + 32,
		y: final?.y,
	});
	expect(layout.width).toBeGreaterThanOrEqual(
		(layout.champion?.x ?? 0) + CARD_W,
	);
	// One more column than the same bracket without the champion.
	expect(layout.width).toBeGreaterThan(
		layoutBracket(knockout, { decides: false }).width + CARD_W,
	);
});

test("without a known champion the decisive stage keeps its width", () => {
	const pending = { ...knockout, champion: null };
	expect(layoutBracket(pending, { decides: true })).toEqual(
		layoutBracket(pending, { decides: false }),
	);
});
