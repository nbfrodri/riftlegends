import type { BudgetRequest, Money } from "@rift-legends/contracts";
import { SCALE } from "../math/fixed";
import { idiv, roundHalfEven } from "../math/int";

// «Pedir más» (plan 30, A1 and A2): one answer for any club, without dice. The
// figures are starting values, to calibrate with M1.

/** What is asked for, as a share of the yearly transfer budget. */
const ASKED_SHARE = 2500;
/** Mean of reputation and trust from which the board gives all of it. */
const GRANTS_ALL = 7500;
/** And half of it. Below this, nothing. */
const GRANTS_HALF = 5500;

/** What a club with this yearly budget, before cuts, would ask for. */
export const requestedAmount = (base: Money): Money =>
	roundHalfEven(base * ASKED_SHARE, SCALE);

export function answerRequest({
	base,
	reputation,
	trust,
}: { readonly base: Money } & Pick<
	BudgetRequest,
	"reputation" | "trust"
>): Omit<BudgetRequest, "team"> {
	const asked = requestedAmount(base);
	const support = idiv(reputation + trust, 2);
	const answer = { asked, reputation, trust };
	if (support >= GRANTS_ALL)
		return { ...answer, granted: asked, reason: "trusted" };
	return {
		...answer,
		granted: support >= GRANTS_HALF ? roundHalfEven(asked, 2) : 0,
		reason: trust < reputation ? "trust" : "reputation",
	};
}
