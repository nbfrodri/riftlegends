import type { KeptMail } from "@rift-legends/contracts";
import type { careersCore } from "./careers-core";
import { withView } from "./with-view";

// The mail of a made-up career for the tests of its screen (#2123).

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

/** Messages that wait for the user's answer. */
export const waiting = {
	offers: (player: string, day: number, change: object = {}) => ({
		kind: "offers",
		id: `offers-${player}`,
		player,
		club: "shoal",
		fee: 610_000,
		clause: false,
		offers: [`market-2026-0-shoal-${player}`],
		day,
		...change,
	}),
	requests: (asks: string, players: string[], day: number) => ({
		kind: "requests",
		id: `requests-${asks}-${day}`,
		asks,
		players,
		day,
	}),
	bench: (club: string, day: number) => ({
		kind: "bench",
		id: `bench-${club}`,
		offerId: `bench-${club}`,
		club,
		day,
	}),
	counter: (change: object) => ({
		kind: "counter",
		id: "counter-mine",
		offerId: "mine",
		by: "player",
		amount: 490_000,
		club: "shoal",
		day: null,
		...change,
	}),
};

/** A message to read, from the fact `position`. */
export const kept = (kind: string, position: number, change: object) => ({
	kind,
	id: `${kind}@${position}`,
	position,
	news: position,
	team: "forge",
	year: 2026,
	day: 2,
	...change,
});

export const objective = (position: number, met = true) =>
	kept("objective", position, {
		objective: {
			kind: "placement",
			id: "rift-league",
			competition: "rift-league",
			target: "final",
		},
		met,
		placement: 2,
	});

interface Mail {
	readonly waiting?: readonly object[];
	readonly kept?: readonly object[];
	/** What follows, a page each. */
	readonly older?: readonly (readonly object[])[];
	/** Since which fact each that waits is new. */
	readonly news?: Readonly<Record<string, number>>;
	readonly end?: number;
}

/** The core tells this mail. */
export function withMail(
	apis: Pick<Apis, "core">,
	{ waiting = [], kept = [], older = [], news = {}, end = 1_000 }: Mail,
) {
	const pages = [kept, ...older];
	withView(apis, "career.waitingMail", () => waiting as never);
	withView(apis, "career.keptMail", (_, params) => {
		const { before } = params as { before?: { id: string } };
		const cursorOf = (at: number) => {
			const { position, id } = (pages[at] ?? []).at(-1) as {
				position: number;
				id: string;
			};
			return { position, id };
		};
		const page = before
			? pages.findIndex((_, at) => cursorOf(at).id === before.id) + 1
			: 0;
		return {
			messages: pages[page] ?? [],
			next: page + 1 < pages.length ? cursorOf(page) : null,
			waiting: news,
			end,
		} as unknown as KeptMail;
	});
}
