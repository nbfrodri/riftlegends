import { NOTHING_RESERVED } from "./caps";
import type { DilemmaInput } from "./pick";
import type { ClubEvent, ClubNow, Situation, SplitObjective } from "./shape";

/** A split of ten teams, six of them in the playoffs. */
export const split = (
	target: SplitObjective["target"],
	playoffs = 6,
): SplitObjective => ({ target, playoffs, teams: 10 });

/** A club asked for the playoffs, with four million for transfers. */
export const club = (changes: Partial<ClubNow> = {}): ClubNow => ({
	id: "forge",
	season: 2027,
	day: 1000,
	transferBudget: 4_000_000,
	transfersLeft: 4_000_000,
	wageCap: 5_000_000,
	wages: 4_500_000,
	nextSplit: split("playoffs"),
	inDanger: true,
	windowCloses: { next: 1040, betweenSplits: 1100 },
	odds: {},
	...changes,
});

/** Third when the playoffs were asked for, on the day of the pick. */
export const beatIt = (
	changes: Partial<Extract<ClubEvent, { kind: "objectiveMet" }>> = {},
): ClubEvent => ({
	kind: "objectiveMet",
	day: 1000,
	asked: split("playoffs"),
	placement: 3,
	...changes,
});

export const input = (changes: Partial<DilemmaInput> = {}): DilemmaInput => ({
	seed: 7,
	club: club(),
	events: [beatIt()],
	past: [],
	open: false,
	reserved: NOTHING_RESERVED,
	promises: [],
	requests: [],
	outOfRounds: [],
	reachable: ["secondSeries", "windowClose", "nextSeries"],
	...changes,
});

/** A dilemma any preseason brings, with two options always possible. */
export const row = (
	id: string,
	changes: Partial<Situation> = {},
): Situation => ({
	id,
	family: "press",
	asker: "press",
	weight: 2,
	when: { event: "preseason", all: [] },
	until: "secondSeries",
	options: [
		{ id: "spend", effects: [{ kind: "transfers", share: -200 }] },
		{ id: "save", effects: [{ kind: "transfers", share: 200 }] },
	],
	...changes,
});
