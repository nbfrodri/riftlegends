import {
	MAX_CONTRACT_YEARS,
	type MarketOutlook,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type { windowText } from "../../../market/window-text";
import type { wordsFor } from "./commands";
import type { ContractFile } from "./contract-data";

// Where each thing the user can do with him stands (plan 17, F2 and F3;
// #1885), in words: what its button says under it (#1886).

type Actions = MarketOutlook["actions"];
type Refusal = NonNullable<NonNullable<Actions["offer"]>["refusal"]>;

export interface ActionState {
	readonly key: "sign" | "clause" | "release" | "sell" | "renew";
	readonly text: string;
	readonly note?: string | null;
	/** It cannot be done now, and `text` or `note` says why. */
	readonly off: boolean;
	/** What it does has a cost that its button does not say. */
	readonly warn?: boolean;
}

export interface Words {
	readonly t: Translate;
	readonly short: (dollars: number) => string;
	readonly window: ReturnType<typeof windowText>;
	/** Whether it is open for who signs with the roster locked too. */
	readonly isOpen: boolean;
	readonly lockedBy: string | null;
	readonly teamName: ContractFile["teamName"];
	readonly who: ReturnType<typeof wordsFor>;
}

/** Whether their club could be paid for them on some day. */
const hasPrice = ({ kind, market }: ContractFile["person"]) =>
	kind === "player" ? market.price !== null : !!market.contract?.buyout;

/**
 * Whether a day is half played, which stops everything at once: a refusal of
 * one thing alone with that code is about him.
 */
const isMidDay = (actions: Actions, { person, whose }: ContractFile) =>
	(whose !== "other" || hasPrice(person)) &&
	Object.values(actions).every(
		(action) => !action || action.refusal?.code === "wrong-action",
	);

/** With what to say when the core gives no reason of its own. */
type Told = Words & {
	readonly notNow: string;
	readonly isOwn: boolean;
};

type Said = Omit<ActionState, "key" | "off">;

/**
 * With the market closed, ending the day changes nothing but a renewal and what
 * can always be done with the staff: hiring who is free and sacking.
 */
function closedToo(actions: Actions, isStaff: boolean): Actions {
	const refusal: Refusal = { code: "window-closed", params: {} };
	const { offer, clause, sell, release } = actions;
	if (isStaff) return { ...actions, clause: clause && { refusal } };
	return {
		...actions,
		offer: offer && { refusal },
		clause: clause && { refusal },
		sell: sell && { ...sell, refusal },
		release: release && { ...release, refusal },
	};
}

/** The market of the user's club today, and until when. */
const marketNow = ({ t, window, lockedBy }: Told): Said => ({
	text: lockedBy
		? window.word
		: t(window.open ? "contract.state.open" : "contract.state.closed"),
	note: window.when,
});

/** When someone free answers: with the market open, they wait for more offers. */
export const whenSigned = ({ t, isOpen, who }: Words) =>
	t(
		isOpen || !who.context
			? "contract.answer.choosesLater"
			: "contract.form.heAnswers",
	);

/** What a limit of the league forbids: a place, an import or the wage. */
function byRule({ params }: Refusal, { t, isOwn }: Told) {
	if (params.rule === "maxRosterSize") return t("contract.state.full");
	if (params.rule !== "importSlots") return t("contract.state.wages");
	return t(isOwn ? "contract.state.importNext" : "contract.state.noSlots");
}

const byRoster = ({ params }: Refusal, { t, isOwn, teamName }: Told) => {
	if (typeof params.role !== "string") return t("contract.state.tooFew");
	const role = t(`market.role.${params.role}` as "market.role.top");
	if (isOwn) return t("contract.state.onlyOne", { role });
	return typeof params.team === "string"
		? t("contract.state.clubWithout", { club: teamName(params.team), role })
		: t("contract.state.leftWithout", { role });
};

/** Why the core refuses it, as it is about him and the user's club. */
function whyNot(refusal: Refusal, words: Told): Said {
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
		case "promised-no-signings":
			return { text: t("errors.promised-no-signings") };
		case "invalid-command":
			// Under contract at the other job.
			return ["player", "staff"].includes(String(refusal.params.path))
				? { text: t("contract.state.staff", words.who) }
				: { text: words.notNow };
		default:
			return { text: words.notNow };
	}
}

/** Why a player of the user's cannot be sold today, in words. */
export const whyNotSold = (refusal: Refusal, words: Words) =>
	whyNot(refusal, {
		...words,
		isOwn: true,
		// All that is left is a day half played.
		notNow: words.t("contract.state.midDay"),
	}).text;

/** Why the user cannot make an offer, in words. */
export const whyNotSigned = (refusal: Refusal, words: Words) =>
	whyNot(refusal, {
		...words,
		isOwn: false,
		notNow: words.t("contract.state.notNow"),
	}).text;

/** The same under the form, with how much money is missing. */
export function whyNotOffered(refusal: Refusal, words: Words) {
	const { code, params } = refusal;
	const amount = words.short(Number(params.by));
	if (code === "over-budget") return words.t("contract.form.short", { amount });
	// Of the board or of the league.
	if (code === "over-wage-cap" || params.rule === "salaryCap")
		return words.t("contract.form.over", { amount });
	return whyNotSigned(refusal, words);
}

const release = (
	{ refusal, cost }: NonNullable<Actions["release"]>,
	words: Told,
): Said => {
	const costs = words.t("contract.state.cost", { amount: words.short(cost) });
	if (!refusal) return { text: costs };
	return refusal.code === "window-closed"
		? { text: costs, note: words.window.when }
		: { ...whyNot(refusal, words), note: costs };
};

/**
 * He goes up for sale on any day; what is told is if somebody can buy him.
 * Taking him off it can break a promise.
 */
const sell = (
	{ refusal, breaks }: NonNullable<Actions["sell"]>,
	{ person }: ContractFile,
	words: Told,
): Said => {
	if (person.market.status === "listed")
		return breaks
			? { text: words.t(`contract.state.breaks.${breaks}`), warn: true }
			: { text: words.t("contract.state.unlist") };
	if (!refusal) return { text: words.t("contract.request.sellNote") };
	return refusal.code === "window-closed"
		? { text: words.window.when ?? words.window.word }
		: whyNot(refusal, words);
};

const renew = (
	{ refusal }: NonNullable<Actions["renew"]>,
	{ person, season }: ContractFile,
	words: Told,
): Said => {
	const { t } = words;
	if (!refusal)
		return {
			text: t("contract.state.renewUntil", {
				year: season + MAX_CONTRACT_YEARS - 1,
			}),
		};
	return refusal.code === "invalid-command" && refusal.params.path === "years"
		? {
				text: t("contract.state.signedUntil", {
					year: person.market.contract?.untilSeason,
				}),
			}
		: whyNot(refusal, words);
};

/** In the order their buttons will have, the main one last. */
export function actionStates(
	file: ContractFile,
	given: Actions,
	texts: Words,
): ActionState[] {
	const isStaff = file.person.kind === "staff";
	const midDay = isMidDay(given, file);
	const actions =
		midDay && !texts.window.open ? closedToo(given, isStaff) : given;
	const { offer, clause } = actions;
	const words: Told = {
		...texts,
		isOwn: file.whose === "own",
		notNow: texts.t(midDay ? "contract.state.midDay" : "contract.state.notNow"),
	};
	return [
		actions.release && {
			key: "release" as const,
			off: actions.release.refusal !== null,
			...release(actions.release, words),
		},
		actions.sell && {
			key: "sell" as const,
			off: midDay,
			...(midDay ? { text: words.notNow } : sell(actions.sell, file, words)),
		},
		actions.renew && {
			key: "renew" as const,
			off: actions.renew.refusal !== null,
			...renew(actions.renew, file, words),
		},
		clause && {
			key: "clause" as const,
			off: clause.refusal !== null,
			...(clause.refusal
				? whyNot(clause.refusal, words)
				: { text: words.t("contract.state.clauseOk") }),
		},
		offer && {
			key: "sign" as const,
			off: offer.refusal !== null,
			...(offer.refusal
				? whyNot(offer.refusal, words)
				: isStaff
					? { text: whenSigned(words) }
					: marketNow(words)),
		},
	].filter((state) => state !== null);
}
