import type {
	DirectorWork,
	MarketClosed,
	MarketNegotiations,
	MarketOpinions,
	StaffId,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";

// The three yeses of a signing (plan 17, G1; #1887): what the other club, the
// user and the person say in a negotiation, each in its cell.

export type OpenTalk = MarketNegotiations[number];
export type ClosedTalk = MarketClosed[number];
type Said = MarketOpinions["received"][number];

/**
 * `turn`: the user has to answer. `asks`: it would do for a figure. `none`:
 * nothing to say, or nobody asked them.
 */
export type CellState = "yes" | "no" | "wait" | "asks" | "turn" | "none";
export interface TalkCell {
	readonly state: CellState;
	readonly text: string;
	readonly amount?: string;
}
export interface TalkCells {
	readonly club: TalkCell;
	readonly you: TalkCell;
	readonly person: TalkCell;
}

export interface CellWords {
	readonly t: Translate;
	/** Whole, for a salary, and in millions, for a fee. */
	readonly money: (dollars: number) => string;
	readonly short: (dollars: number) => string;
	readonly teamName: (team: string) => string;
	/** The user's club. */
	readonly team: string;
	/** Of the sporting director who made the last round. */
	readonly staffName: (id: StaffId) => string;
}

type Terms = Pick<OpenTalk, "from" | "to" | "kind" | "fee" | "salary">;

const NOTHING: TalkCell = { state: "none", text: "" };

const yearly = ({ t, money }: CellWords, salary: number) =>
	t("market.talks.yearly", { amount: money(salary) });

/** The club that is not the user's; `null` if there is none in the talk. */
export const otherClub = ({ from, to }: Terms, team: string) =>
	from === team ? (to === team ? null : to) : from;

/** What stands for the other club when nobody else has a say. */
function noClub({ to }: Terms, words: CellWords, isOver: boolean): TalkCell {
	const { t } = words;
	const free = isOver ? "market.talk.wasFree" : "market.talk.free";
	return {
		state: "none",
		text: t(to === null ? free : "market.talk.yours"),
	};
}

/** Another club wants someone of the user's. */
function receivedCells(
	talk: OpenTalk,
	said: Said | undefined,
	words: CellWords,
): TalkCells {
	const { t, short } = words;
	const isClause = talk.kind === "buyout";
	const { answer, ask } = said?.opinion ?? {};
	const person = (): TalkCell => {
		if (answer === "counter")
			return {
				state: "asks",
				text: t("market.talk.wouldGoFor"),
				...(ask != null && { amount: yearly(words, ask) }),
			};
		if (answer === "reject")
			return { state: "no", text: t("market.talk.staysPut") };
		return answer ? { state: "yes", text: t("market.talk.wouldGo") } : NOTHING;
	};
	return {
		club: {
			state: "yes",
			text: t(isClause ? "market.talk.paysClause" : "market.talk.offers"),
			amount: short(talk.fee),
		},
		you: isClause
			? { state: "none", text: t("market.talk.cannotRefuse") }
			: { state: "turn", text: t("market.talk.sellHim") },
		person: person(),
	};
}

/** What a director who has stopped waits for, if anything still stops them. */
function directorNow(stopped: DirectorWork["stopped"] | undefined) {
	if (!stopped) return "directorCanGoOn";
	return stopped === "clubLimits" ? "directorHeld" : "directorWaits";
}

/** An offer of the user's club. */
function ownCells(talk: OpenTalk, words: CellWords): TalkCells {
	const { t, short } = words;
	const { asks, to, kind, fee, salary, director } = talk;
	const name = director && words.staffName(director.person);
	const clubAsks = asks?.by === "club";
	const offered = clubAsks ? short(fee) : yearly(words, salary);
	const club = (): TalkCell => {
		if (to === null || to === words.team) return noClub(talk, words, false);
		if (clubAsks)
			return {
				state: "asks",
				text: t("market.talk.wants"),
				amount: short(asks.amount),
			};
		return {
			state: "yes",
			text: t(kind === "buyout" ? "market.talk.clause" : "market.talk.sells"),
			amount: short(fee),
		};
	};
	return {
		club: club(),
		you: asks
			? {
					state: "turn",
					text: name
						? t(`market.talk.${directorNow(director?.stopped)}`, { name })
						: t("market.talk.youOffered", { amount: offered }),
				}
			: {
					state: "yes",
					text: name
						? t("market.talk.directorOffers", { name })
						: t("market.talk.youOffer"),
					amount: offered,
				},
		person: asks
			? clubAsks
				? NOTHING
				: {
						state: "asks",
						text: t("market.talk.wants"),
						amount: yearly(words, asks.amount),
					}
			: { state: "wait", text: t("market.talk.interested") },
	};
}

export const openCells = (
	talk: OpenTalk,
	said: Said | undefined,
	words: CellWords,
) =>
	talk.from === words.team
		? ownCells(talk, words)
		: receivedCells(talk, said, words);

/** What the person said in the end, whoever made the offer. */
function lastPerson(talk: ClosedTalk, words: CellWords): TalkCell {
	const { t, teamName, team } = words;
	const { chose, outcome, person, kind, from, to } = talk;
	const ask = talk.asked.person;
	const isMine = from === team;
	const text = (own: string, other: string) =>
		t((isMine ? own : other) as never);
	if (chose !== null)
		return {
			state: "no",
			text: t("market.talk.chose", { club: teamName(chose) }),
		};
	if (outcome === "signed")
		return {
			state: "yes",
			text: text(
				kind === "renew" ? "market.talk.renews" : "market.talk.signs",
				"market.talk.leaves",
			),
		};
	if (person === "counter")
		return {
			state: "asks",
			text: text("market.talk.wanted", "market.talk.wouldGoFor"),
			...(ask !== null && { amount: yearly(words, ask) }),
		};
	if (person === "reject")
		return {
			state: "no",
			text: text(
				to === null ? "market.talk.refused" : "market.talk.prefersClub",
				"market.talk.stayedPut",
			),
		};
	if (person === null) return NOTHING;
	return {
		state: "yes",
		text: text("market.talk.wasInterested", "market.talk.wouldGo"),
	};
}

/** What the user said to another club. */
function closedAnswer(talk: ClosedTalk, words: CellWords): TalkCell {
	const { t, short } = words;
	const { kind, club, asked, ended, chose, outcome } = talk;
	const ask = asked.club;
	if (kind === "buyout")
		return { state: "none", text: t("market.talk.couldNotRefuse") };
	if (ended) return { state: "no", text: t(`market.talk.${ended}`) };
	// They chose somebody else before the user had to answer.
	if (chose !== null && club === null) return NOTHING;
	if (club === "counter")
		return {
			state: "asks",
			text: t("market.talk.youAsked"),
			...(ask !== null && { amount: short(ask) }),
		};
	if (club === "accept")
		return {
			state: "yes",
			text: t(
				outcome === "signed"
					? "market.talk.youSold"
					: "market.talk.youAccepted",
			),
		};
	return {
		state: "no",
		text: t(
			club === "reject" ? "market.talk.youRefused" : "market.talk.unanswered",
		),
	};
}

function closedReceived(talk: ClosedTalk, words: CellWords): TalkCells {
	const { t, short } = words;
	const isClause = talk.kind === "buyout";
	return {
		club: {
			state: "yes",
			text: t(isClause ? "market.talk.paidClause" : "market.talk.offered"),
			amount: short(talk.fee),
		},
		you: closedAnswer(talk, words),
		person: lastPerson(talk, words),
	};
}

/** What the user's club offered in the end, or its director for it (D4). */
function lastOffer(talk: ClosedTalk, words: CellWords): TalkCell {
	const { t, short, staffName } = words;
	const { fee, salary, club, outcome, director } = talk;
	const name = director && staffName(director.person);
	if (outcome === "withdrawn") {
		const limit = director?.stopped;
		return {
			state: "no",
			text:
				name && limit && limit !== "clubLimits"
					? t(`market.talk.directorWithdrew.${limit}`, { name })
					: t("market.talk.withdrawn"),
		};
	}
	const saved = [
		director?.saved?.fee && short(director.saved.fee),
		director?.saved?.salary && yearly(words, director.saved.salary),
	].filter(Boolean);
	if (name && saved.length)
		return {
			state: "yes",
			text: t("market.talk.directorSaved", { name }),
			amount: saved.join(" + "),
		};
	// To a club that did not sell, the fee is what was not enough.
	const isFee = club === "counter" || club === "reject";
	return {
		state: "yes",
		text: name
			? t("market.talk.directorOffered", { name })
			: t("market.talk.offeredBefore"),
		amount: isFee ? short(fee) : yearly(words, salary),
	};
}

function closedOwn(talk: ClosedTalk, words: CellWords): TalkCells {
	const { t, short } = words;
	const { to, kind, fee, club } = talk;
	const ask = talk.asked.club;
	const other = (): TalkCell => {
		if (to === null || to === words.team) return noClub(talk, words, true);
		if (kind === "buyout")
			return {
				state: "yes",
				text: t("market.talk.clause"),
				amount: short(fee),
			};
		if (club === "counter")
			return {
				state: "asks",
				text: t("market.talk.wanted"),
				...(ask !== null && { amount: short(ask) }),
			};
		if (club === "reject")
			return { state: "no", text: t("market.talk.notSold") };
		return club === null
			? NOTHING
			: { state: "yes", text: t("market.talk.sold"), amount: short(fee) };
	};
	return {
		club: other(),
		you: lastOffer(talk, words),
		person: lastPerson(talk, words),
	};
}

export const closedCells = (talk: ClosedTalk, words: CellWords) =>
	talk.from === words.team
		? closedOwn(talk, words)
		: closedReceived(talk, words);
