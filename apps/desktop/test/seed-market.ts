import type { SavedMarket, StaffMember } from "@rift-legends/contracts";
import type { careersCore, SavedState } from "./careers-core";

// Offers and requests put in a saved career, as the core keeps them (#1620),
// without playing until they come. What the core says of them and what an
// answer does is its own.

type Negotiation = SavedMarket["negotiations"][number];
type Request = NonNullable<SavedMarket["requests"]>[number];

export const PLAYER = "forge-sub";

export const contractIn = ({ contracts }: SavedState, id: string) => {
	const contract = contracts.find(({ player }) => player === id);
	if (!contract) throw new Error(`${id} has no contract`);
	return contract;
};

/** An offer of Shoal's for Forge's substitute, unless `terms` says otherwise. */
export const offer = (terms: object = {}) => {
	const made = {
		from: "shoal",
		to: "forge",
		player: PLAYER,
		kind: "transfer",
		round: 1,
		fee: 10_000,
		salary: 1_500_000,
		years: 2,
		season: 2026,
		window: 0,
		status: "received",
		...terms,
	};
	return {
		offerId: `market-2026-0-${made.from}-${made.player}`,
		...made,
	} as Negotiation;
};

export const request = (terms: object = {}) =>
	({
		player: PLAYER,
		kind: "leave",
		window: 0,
		until: 28,
		status: "open",
		...terms,
	}) as Request;

/** A closed career of Forge's with `seed` in its market. */
export function careerWith(
	careers: ReturnType<typeof careersCore>,
	seed: (state: SavedState) => Partial<SavedMarket>,
) {
	const [id = ""] = careers.create({ name: "Forge", bench: true });
	careers.edit(id, (state) => Object.assign(state.market, seed(state)));
	return id;
}

/** A closed career in November 2026, on the day the season of 2027 opens. */
export function inNovember(
	careers: ReturnType<typeof careersCore>,
	staff?: StaffMember[],
) {
	const [id = ""] = careers.create({
		name: "Forge",
		bench: true,
		...(staff && { staff }),
	});
	careers.playSeason(id);
	careers.edit(id, (state) => {
		state.sacked = null;
		state.offers = [];
	});
	careers.send(id, "career.nextSeason", {});
	return id;
}
