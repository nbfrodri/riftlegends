import type { Asker, Situation } from "./shape";

/** The dilemmas a career can bring (plan 55 §3), by the plan's number. */
export const DILEMMAS: readonly Situation[] = [
	// D1: the split went better than asked.
	{
		id: "board-challenge",
		family: "board",
		asker: "board",
		pattern: "money",
		weight: 2,
		when: {
			event: "objectiveMet",
			all: ["betterThanAsked", "splitLeft", "stepAbove"],
		},
		until: "secondSeries",
		options: [
			{
				id: "accept",
				effects: [
					{ kind: "transfers", share: 800 },
					{ kind: "target", to: "up" },
				],
			},
			{
				id: "no-advance",
				later: {
					promise: { kind: "place" },
					kept: [{ kind: "transfers", share: 1000, season: "next" }],
					broken: [{ kind: "transfers", share: -600, season: "next" }],
				},
			},
			{
				id: "wages",
				effects: [
					{ kind: "wageCap", share: 300 },
					{ kind: "transfers", share: -400 },
				],
			},
		],
	},
	// D2: an objective missed, with the job in danger.
	{
		id: "last-chance",
		family: "board",
		asker: "board",
		pattern: "money",
		weight: 3,
		when: {
			event: "objectiveMissed",
			all: ["inDanger", "splitLeft"],
		},
		until: "secondSeries",
		options: [
			{
				id: "stake-the-job",
				effects: [
					{ kind: "transfers", share: 800 },
					{ kind: "target", to: "up" },
				],
			},
			{
				id: "need-time",
				effects: [
					{ kind: "target", to: "down" },
					{ kind: "transfers", share: -800, season: "next" },
				],
			},
			{
				id: "same-squad",
				effects: [{ kind: "target", to: "down" }],
				later: { promise: { kind: "noSignings" } },
			},
		],
	},
	// D5: the contracts do not fit the new wage cap.
	{
		id: "wages-over-cap",
		family: "board",
		asker: "board",
		pattern: "money",
		weight: 2,
		when: { event: "preseason", all: ["wagesOverCap"] },
		until: "secondSeries",
		options: [
			{
				id: "move-money",
				effects: [{ kind: "fitWages", upTo: 400, price: 2, spending: 1200 }],
			},
			{
				id: "promise-cuts",
				effects: [{ kind: "wageCap", share: 400, until: "splitWindow" }],
				later: {
					promise: { kind: "wagesUnderCap" },
					broken: [{ kind: "transfers", share: -1000, season: "next" }],
				},
			},
		],
	},
];

/** Who asked, by the id of the situation; nobody if this build has it no more. */
export const askerOf = (situation: string): Asker | undefined =>
	DILEMMAS.find(({ id }) => id === situation)?.asker;
