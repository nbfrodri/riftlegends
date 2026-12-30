import {
	type OpenDilemma,
	type OpenPromise,
	openDilemma,
	openPromise,
} from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";
import { withView } from "./with-view";

// The decisions and the promises of a made-up career for the tests of their
// card (#2090).

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

const ID = "dilemma-2026-40-board-challenge";

const money = (
	kind: "transfers" | "wageCap",
	season: "this" | "next",
	amount: number,
) => ({ kind, season, amount, share: 0 });

/** «El reto», with its three options, unless `change` says otherwise. */
export const challenge = (change: object = {}): OpenDilemma =>
	openDilemma.parse({
		id: ID,
		situation: "board-challenge",
		asker: "board",
		team: "forge",
		about: [],
		text: 1,
		figures: { place: 3, asked: "playoffs" },
		objective: "rift-league",
		until: "secondSeries",
		day: 27,
		options: [
			{
				id: "accept",
				effects: [
					money("transfers", "this", 208_000),
					{ kind: "target", target: "final", harder: true },
				],
				miss: "trust",
			},
			{
				id: "no-advance",
				effects: [],
				later: {
					on: { kind: "place", target: "final" },
					kept: [money("transfers", "next", 260_000)],
					broken: [money("transfers", "next", -156_000)],
				},
			},
			{
				id: "wages",
				effects: [
					money("wageCap", "this", 234_000),
					money("transfers", "this", -104_000),
				],
			},
		],
		...change,
	});

/** The same question with a bet as its second option, 31 % to win. */
export const bet = (change: object = {}) => {
	const { options } = challenge();
	return challenge({
		options: options.map((option) =>
			option.later
				? {
						...option,
						later: {
							...option.later,
							on: { kind: "bet", on: "final", odds: 3_100 },
						},
					}
				: option,
		),
		...change,
	});
};

/** What the mail tells of it while it waits. */
export const messageOf = ({
	id,
	day,
	situation,
	asker,
	text,
	about,
	figures,
}: OpenDilemma) => ({
	...{ kind: "dilemma", id, day, situation, asker, text, about },
	...(figures && { figures }),
});

export const promise = (change: object = {}): OpenPromise =>
	openPromise.parse({
		dilemma: ID,
		situation: "board-challenge",
		on: { kind: "place", target: "final" },
		kept: [money("transfers", "next", 260_000)],
		broken: [money("transfers", "next", -156_000)],
		day: null,
		progress: null,
		...change,
	});

/** The core tells this question, if any, and these promises. */
export function withDecisions(
	apis: Pick<Apis, "core">,
	open: OpenDilemma | null,
	promises: readonly OpenPromise[] = [],
) {
	withView(apis, "career.dilemma", () => open);
	withView(apis, "career.promises", () => [...promises]);
}
