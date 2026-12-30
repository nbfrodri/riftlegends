import {
	type MarketNegotiations,
	type MarketOpinions,
	playerId,
	type StaffId,
} from "@rift-legends/contracts";
import { useNegotiations, useOpinions } from "../../../market/market-data";
import type { Who } from "./commands";
import type { ContractFile, Matter, Reason } from "./contract-data";

// What the user has under way with a player (plan 17, U1 to U3; #1620): the
// offers other clubs make for him, the user's own and what he asks for. With
// someone of the staff, only the user's own (plan 29, #1944).

type PlayerId = ReturnType<typeof playerId.parse>;
type Offer = MarketNegotiations[number];
type PlayerOffer = Extract<Offer, { readonly player: string }>;
type Said = MarketOpinions["received"][number];
type Own = NonNullable<MarketOpinions["own"]>;

interface Talk<K extends string> {
	readonly kind: K;
	readonly id: string;
	/** Changes with every answer, so that one is never given twice. */
	readonly step: string;
}
export type Received = Talk<"received"> & {
	readonly offer: PlayerOffer;
	readonly said: Said;
};
export type OwnOffer = Talk<"own"> & {
	readonly offer: Offer;
	readonly opinion: Own["opinion"];
	readonly met: Own["met"];
};
export type Asked = Talk<"request"> & {
	readonly player: PlayerId;
	readonly request: NonNullable<MarketOpinions["request"]>;
};
export type AnyTalk = Received | OwnOffer | Asked;

/** The most a club has to pay for them. */
export const clauseOf = ({ person }: ContractFile) =>
	person.market.contract?.buyout ?? 0;

/** Whether nobody published that part of his contract. */
export const isGuess = ({ person }: ContractFile, part: "buyout" | "salary") =>
	person.market.contract?.estimated.includes(part) ?? false;

/** Both views are read again after each answer, and can come one by one. */
function talksOf(
	{ received, own, request }: MarketOpinions,
	offers: MarketNegotiations,
	who: Who,
): AnyTalk[] {
	const talk = <K extends string>(kind: K, id: string) => {
		const offer = offers.find(({ offerId }) => offerId === id);
		return (
			offer && { kind, id, step: `${id}-${offer.round}-${offer.status}`, offer }
		);
	};
	return [
		...received.flatMap((said) => {
			const found = talk("received", said.offerId);
			// Nobody asks the user for the staff.
			return found && "player" in found.offer
				? [{ ...found, offer: found.offer, said }]
				: [];
		}),
		...(own ? [own] : []).flatMap(({ offerId, opinion, met }) => {
			const found = talk("own", offerId);
			return found ? [{ ...found, opinion, met }] : [];
		}),
		...(request && "player" in who
			? [
					{
						kind: "request" as const,
						id: "request",
						step: `${request.kind}-${request.until}`,
						player: who.player,
						request,
					},
				]
			: []),
	];
}

export interface TalksOf {
	readonly talks: readonly AnyTalk[] | undefined;
	readonly error: Error | null;
}

export function useTalks(
	asked: { readonly player: string } | { readonly staff: StaffId },
): TalksOf {
	const who =
		"player" in asked ? { player: playerId.parse(asked.player) } : asked;
	const opinions = useOpinions(who);
	const offers = useNegotiations();
	const isRead = opinions.data !== undefined && offers.data !== undefined;
	return {
		talks: isRead
			? opinions.data && offers.data
				? talksOf(opinions.data, offers.data, who)
				: []
			: undefined,
		error: opinions.error ?? offers.error,
	};
}

type Weighed = Omit<Reason, "estimated">;
/** He says it of a real offer: nothing in it is a guess. */
const certain = (reasons: readonly Weighed[]): Reason[] =>
	reasons.map((reason) => ({ ...reason, estimated: false }));

const matterOf = (offer: Offer, received: boolean): Matter => ({
	kind: "offer",
	salary: offer.salary,
	years: offer.years,
	post: "post" in offer ? offer.post : undefined,
	received,
});

/** How he sees the club that wants him, instead of the user's. */
function wantedBy(file: ContractFile, { offer, said }: Received): ContractFile {
	const { club } = file;
	return {
		...file,
		whose: "other",
		matter: matterOf(offer, true),
		club: club && {
			...club,
			id: offer.from,
			name: file.teamName(offer.from),
			outlook: {
				...club.outlook,
				here: said.club,
				reasons: certain(said.opinion.reasons),
			},
		},
	};
}

/** The contract as what is on the table tells it. */
export function fileOf(file: ContractFile, talk: AnyTalk): ContractFile {
	if (talk.kind === "received") return wantedBy(file, talk);
	const { club } = file;
	const reasons =
		talk.kind === "own" ? talk.opinion?.reasons : talk.request.reasons;
	// His club said no, so he was not asked: only what he already thinks.
	if (!club || !reasons) return file;
	return {
		...file,
		matter:
			talk.kind === "own"
				? matterOf(talk.offer, false)
				: {
						kind: "request",
						ignoredAmbition: !!talk.request.ignoredAmbition,
					},
		club: { ...club, outlook: { ...club.outlook, reasons: certain(reasons) } },
	};
}
