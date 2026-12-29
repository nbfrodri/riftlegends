import { directorAtWork } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { CoreFact } from "../../../../shared/bridge";
import { isDone, last, offeredText, type TalkWords } from "./talk-text";

// What came of what the sporting director did, in a sentence, from its facts
// (plan 30, D4 and U4; #1621).

/** How many offers new instructions took back; `null` without any. */
export function withdrawnText(facts: readonly CoreFact[], t: Translate) {
	const count = facts.filter(
		({ type, limit }) => type === "market.offerAnswered" && limit,
	).length;
	return count ? t("contract.director.withdrew", { count }) : null;
}

/** Who closed it and what each limit left unspent, as `saved` in the views. */
function closedText(
	facts: readonly CoreFact[],
	name: string,
	{ t, money, short }: TalkWords,
) {
	const offer = last(facts, "market.offerMade");
	const { data } = directorAtWork.safeParse(offer?.director);
	const { maxSalary, maxFee } = data?.limits ?? {};
	const paid = Number(offer?.fee ?? 0);
	const saved = {
		salary: maxSalary && money(maxSalary - Number(offer?.salary)),
		fee: maxFee && paid > 0 && short(maxFee - paid),
	};
	if (saved.salary && saved.fee)
		return t("contract.director.savedBoth", { ...saved, name });
	if (saved.salary)
		return t("contract.director.savedSalary", { salary: saved.salary, name });
	if (saved.fee)
		return t("contract.director.savedFee", { fee: saved.fee, name });
	return t("contract.director.closed", { name });
}

/** After handing an operation over, with the instructions it changed. */
export const delegatedText = (
	facts: readonly CoreFact[],
	name: string,
	words: TalkWords,
) =>
	[
		offeredText(facts, words),
		isDone(facts) && closedText(facts, name, words),
		withdrawnText(facts, words.t),
	]
		.filter(Boolean)
		.join(" ");
