import type { Translate } from "@rift-legends/i18n";
import type { CoreFact } from "../../../../shared/bridge";

// What came of an answer of the user's, in a sentence, from its facts (#1620).

export interface TalkWords {
	readonly t: Translate;
	/** Whole, for a salary, and in millions, for a fee. */
	readonly money: (dollars: number) => string;
	readonly short: (dollars: number) => string;
	readonly handle: string;
	/** The other club, if any. */
	readonly club: string;
}

export const last = (facts: readonly CoreFact[], type: string) =>
	facts.filter((fact) => fact.type === type).at(-1);

/** The figure of a counter; `null` if the answer has none. */
const askIn = (answer: CoreFact | undefined) =>
	typeof answer?.ask === "number" ? answer.ask : null;

/** They changed club, or signed again with theirs. */
const DONE = ["market.transferred", "staff.signed", "contract.renewed"];
export const isDone = (facts: readonly CoreFact[]) =>
	facts.some(({ type }) => DONE.includes(type));

/** After selling him or asking for more. */
export function soldText(facts: readonly CoreFact[], words: TalkWords) {
	const { t, handle, club, short } = words;
	if (isDone(facts)) return t("contract.told.sold", { handle, club });
	const answers = facts.filter(({ type }) => type === "market.offerAnswered");
	// Asked for more than they pay, they come back and nobody has agreed yet.
	if (answers.filter(({ by }) => by === "club").at(-1)?.answer === "counter") {
		const offer = last(facts, "market.offerMade");
		return t("contract.told.offersNow", {
			club,
			amount: short(Number(offer?.fee ?? 0)),
		});
	}
	return t(
		answers.at(-1)?.answer === "counter"
			? "contract.told.tooDear"
			: "contract.told.stays",
		{ handle, club },
	);
}

export const refusedText = (
	upset: boolean,
	{ t, handle, club }: TalkWords,
): string =>
	[
		t("contract.told.refused", { club }),
		...(upset ? [t("contract.told.upset", { handle })] : []),
	].join(" ");

/** After an offer of the user's. */
export function offeredText(facts: readonly CoreFact[], words: TalkWords) {
	const { t, handle, club, money, short } = words;
	if (isDone(facts)) return t("contract.told.signed", { handle });
	const answer = last(facts, "market.offerAnswered");
	const ask = askIn(answer);
	if (answer?.by === "club")
		return ask === null
			? t("contract.told.notSold", { club })
			: t("contract.told.clubAsks", { club, amount: short(ask) });
	if (ask !== null)
		return t("contract.told.asks", { handle, amount: money(ask) });
	return t(
		answer?.answer === "reject" ? "contract.told.no" : "contract.told.thinks",
		{ handle },
	);
}
