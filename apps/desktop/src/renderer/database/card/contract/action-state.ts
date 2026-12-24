import type { MarketOutlook } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { windowText } from "../../../market/window-text";
import type { ContractFile } from "./contract-data";

// Where each thing the user can do with him stands (plan 17, F2 and F3;
// #1885), in words. The buttons come with the offers (#1886).

type Actions = MarketOutlook["actions"];
type Refusal = NonNullable<NonNullable<Actions["offer"]>["refusal"]>;

export interface ActionState {
	readonly key: "sign" | "clause" | "release" | "sell" | "renew";
	readonly text: string;
	readonly note?: string | null;
}

interface Words {
	readonly t: Translate;
	readonly short: (dollars: number) => string;
	readonly window: ReturnType<typeof windowText>;
	readonly lockedBy: string | null;
}

type Said = Omit<ActionState, "key">;

/** The market of the user's club today, and until when. */
const marketNow = ({ t, window, lockedBy }: Words): Said => ({
	text: lockedBy
		? window.word
		: t(window.open ? "contract.state.open" : "contract.state.closed"),
	note: window.when,
});

/** What a limit of the league forbids: a place or the wage. */
const byRule = ({ params }: Refusal, { t }: Words) =>
	t(
		params.rule === "maxRosterSize"
			? "contract.state.full"
			: "contract.state.wages",
	);

const byRoster = ({ params }: Refusal, { t }: Words) => {
	const { role } = params;
	return typeof role === "string"
		? t("contract.state.onlyOne", {
				role: t(`market.role.${role}` as "market.role.top"),
			})
		: t("contract.state.tooFew");
};

/** Why the core refuses it, as it is about him and the user's club. */
function whyNot(refusal: Refusal, words: Words): Said {
	const { t, short, window } = words;
	switch (refusal.code) {
		case "window-closed":
			// The user's is open: it is the other club that cannot trade.
			return window.open
				? { text: t("contract.state.theirClub") }
				: marketNow(words);
		case "over-budget":
			return {
				text: t("contract.state.short", {
					amount: short(Number(refusal.params.by)),
				}),
			};
		case "over-wage-cap":
			return { text: t("contract.state.wages") };
		case "league-rule":
			return { text: byRule(refusal, words) };
		case "roster-minimum":
			return { text: byRoster(refusal, words) };
		case "negotiation-over":
			return { text: t("contract.state.over") };
		case "invalid-command":
			return { text: t("contract.state.staff") };
		default:
			return { text: t("contract.state.notNow") };
	}
}

const release = (
	{ refusal, cost }: NonNullable<Actions["release"]>,
	words: Words,
): Said => {
	const costs = words.t("contract.state.cost", { amount: words.short(cost) });
	if (!refusal) return { text: costs };
	return refusal.code === "window-closed"
		? { text: costs, note: words.window.when }
		: { ...whyNot(refusal, words), note: costs };
};

const sell = (
	{ refusal }: NonNullable<Actions["sell"]>,
	{ player }: ContractFile,
	{ t, window }: Words,
): Said => ({
	text: t(
		player.market.status === "listed"
			? "contract.state.listed"
			: "contract.state.notListed",
	),
	note: refusal && window.when,
});

/** The longest contract there is, the season in play included. */
const MAX_YEARS = 3;

const renew = (
	{ refusal }: NonNullable<Actions["renew"]>,
	{ player, season }: ContractFile,
	words: Words,
): Said => {
	const { t } = words;
	if (!refusal)
		return {
			text: t("contract.state.renewUntil", { year: season + MAX_YEARS - 1 }),
		};
	return refusal.code === "invalid-command" && refusal.params.path === "years"
		? {
				text: t("contract.state.signedUntil", {
					year: player.market.contract?.untilSeason,
				}),
			}
		: whyNot(refusal, words);
};

/** In the order their buttons will have, the main one last. */
export function actionStates(
	file: ContractFile,
	actions: Actions,
	words: Words,
): ActionState[] {
	const { offer, clause } = actions;
	return [
		actions.release && {
			key: "release" as const,
			...release(actions.release, words),
		},
		actions.sell && {
			key: "sell" as const,
			...sell(actions.sell, file, words),
		},
		actions.renew && {
			key: "renew" as const,
			...renew(actions.renew, file, words),
		},
		clause && {
			key: "clause" as const,
			...(clause.refusal
				? whyNot(clause.refusal, words)
				: { text: words.t("contract.state.clauseOk") }),
		},
		offer && {
			key: "sign" as const,
			...(offer.refusal ? whyNot(offer.refusal, words) : marketNow(words)),
		},
	].filter((state) => state !== null);
}
