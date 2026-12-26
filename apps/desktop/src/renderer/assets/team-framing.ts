import type { PhotoHead } from "@rift-legends/contracts/real-photos";

// Up to five people as a photo of their team (#1723): where each one stands so
// that nobody covers the head or the hair of another. The rest of the people
// of the app have a slot of their own (`framing`).

/** Someone of the photo, from left to right. */
export interface TeamMate {
	/** Without one, a drawing stands for them. */
	readonly head: PhotoHead | undefined;
	/** The size of their head to the others': who is nearer is in front. */
	readonly near: number;
}

/** Where someone stands, in pixels. */
export interface Standing {
	/** Of the head, hair included. */
	readonly left: number;
	readonly head: readonly [width: number, height: number];
	/** From the chin to the bottom edge. */
	readonly chin: number;
	/** What there is of the person under the chin. */
	readonly body: number;
}

/** The head of the drawing: its width and its body, in heights of the head. */
const DRAWN = { wide: 0.72, body: 0.6 };
/** Room for the outer shoulders, in heights of the head. */
const SIDE = 0.13;
/** Between two heads, in pixels. */
const GAP = 5;
/** The most body that shows under a chin, in heights of the head. */
const BODY = 0.52;
/** A head to the photo's height: more would be a face without a person. */
const TALL = 0.7;
/** The same with the body under it, which leaves air over the hair. */
const FILLED = 0.95;
/** How far under a chin the shoulders of a photo and of a drawing start. */
const SHOULDER = { photo: 0.14, drawing: 0.04 };

/** A head's width and the body under it, in heights of the head. */
function shape(head: PhotoHead | undefined) {
	if (!head) return DRAWN;
	const [, y, width, height] = head.box;
	return { wide: width / height, body: (head.end - y - height) / height };
}

/**
 * Heads never share a column, so what covers someone covers a shoulder. All of
 * them are as big as the width and the height allow, and who is in front bends
 * down until their shoulders are under the chins beside them.
 */
export function standing(
	team: readonly TeamMate[],
	[width, height]: readonly [width: number, height: number],
): Standing[] {
	const [first, last] = [team[0], team.at(-1)];
	if (!first || !last) return [];
	const people = team.map(({ head, near }) => ({
		...shape(head),
		near,
		shoulder: head ? SHOULDER.photo : SHOULDER.drawing,
	}));
	const gaps = GAP * (people.length - 1);
	const units =
		people.reduce((sum, { wide, near }) => sum + wide * near, 0) +
		SIDE * (first.near + last.near);
	/** The height of a head at `near` 1. */
	const size = Math.min(
		(width - gaps) / units,
		...people.map(
			({ near, body }) =>
				(height * Math.min(TALL, FILLED / (1 + Math.min(body, BODY)))) / near,
		),
	);
	const free = (width - gaps - units * size) / (people.length + 1);
	const chins = lowered(
		people.map(({ near, body, shoulder }) => ({
			near,
			chin: Math.min(body, BODY) * near * size,
			under: shoulder * near * size,
		})),
	);
	let left = SIDE * first.near * size + free;
	return people.map(({ wide, body, near }, at) => {
		const tall = near * size;
		const place = {
			left,
			head: [wide * tall, tall] as const,
			chin: chins[at] ?? 0,
			body: body * tall,
		};
		left += wide * tall + GAP + free;
		return place;
	});
}

interface Chin {
	readonly near: number;
	readonly chin: number;
	/** How much higher than the chin beside it this one may be. */
	readonly under: number;
}

/** The chins once whoever is in front of a neighbour is low enough. */
function lowered(people: readonly Chin[]): number[] {
	const chins = people.map(({ chin }) => chin);
	// Lowering someone may lower who is as near beside them: once per person.
	for (const _ of people)
		for (const [at, { near, under }] of people.entries())
			for (const beside of [at - 1, at + 1]) {
				const other = people[beside];
				if (other && other.near <= near)
					chins[at] = Math.min(chins[at] ?? 0, (chins[beside] ?? 0) + under);
			}
	return chins;
}
