import {
	type MarketOpening,
	playerId,
	type StaffId,
} from "@rift-legends/contracts";
import type { SeasonCommand } from "../../../careers/season-command";
import type { ContractFile } from "./contract-data";

// What the contract of a card sends to the core. A player and someone of the
// staff have the same steps, each with commands of their own (plan 29, #1944).

type Person = ContractFile["person"];
type OfferPayload = Extract<
	SeasonCommand,
	{ readonly kind: "market.offer" | "staff.offer" }
>["payload"];
/** As both the queries and the commands take it. */
export type Who =
	| { readonly player: ReturnType<typeof playerId.parse> }
	| { readonly staff: StaffId };

export type Terms = Pick<MarketOpening["terms"], "fee" | "salary" | "years"> & {
	readonly post?: MarketOpening["post"];
};

/** Who a query is of. */
export const idOf = (person: Person): Who =>
	person.kind === "staff"
		? { staff: person.id }
		: { player: playerId.parse(person.id) };

/**
 * An offer, to ask what it would do or to send it. The clause of the staff is
 * not a choice, nor is the post of who renews: they keep theirs.
 */
export function offerOf(
	{ person, whose }: Pick<ContractFile, "person" | "whose">,
	{ fee, salary, years, post }: Terms,
): OfferPayload {
	const who = idOf(person);
	if ("player" in who) return { ...who, salary, years, fee };
	return { ...who, salary, years, ...(whose !== "own" && post && { post }) };
}

export const offerCommand = (payload: OfferPayload): SeasonCommand =>
	"staff" in payload
		? { kind: "staff.offer", payload }
		: { kind: "market.offer", payload };

export function releaseCommand(person: Person): SeasonCommand {
	const payload = idOf(person);
	return "staff" in payload
		? { kind: "staff.release", payload }
		: { kind: "contract.release", payload };
}

/** The words of the staff, where theirs are not those of a player. */
export const wordsFor = ({ kind }: Pick<Person, "kind">) =>
	kind === "staff" ? ({ context: "staff" } as const) : {};
