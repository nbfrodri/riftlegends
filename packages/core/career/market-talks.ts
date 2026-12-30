import {
	type ClubDecision,
	MAX_ROUNDS,
	type MarketNegotiation,
} from "@rift-legends/contracts";
import {
	type DecisionOption,
	decide,
	type Limit,
	rankOptions,
	toldDecision,
} from "../club-ai/decide";
import { type SigningCase, signingLines } from "../club-ai/signing";
import type { limitsLeft } from "../finance/limits";
import { min } from "../math/int";
import type { MarketStep } from "./market-deals";
import {
	contractOf,
	type MarketPlayer,
	type MarketState,
} from "./market-people";
import { profileOf } from "./market-squads";
import { isShortRenewal, sendOffer } from "./negotiation";

// How an AI club negotiates with one player (plan 17, N1; plan 52, §4.1;
// #1619): the same offers and rounds as the user, and in each one it decides
// with what it has been told, never with what the player hides.

/** The years an offer can last. */
const LENGTHS = [1, 2, 3] as const;

/** What the club would pay for him before anyone has answered. */
export interface Pursuit {
	readonly club: string;
	readonly player: MarketPlayer;
	readonly need: SigningCase["need"];
	readonly than: number;
	readonly age: number;
	readonly salary: number;
	readonly fee: number;
	readonly forSale: boolean;
	/** Whether he would be one import too many among the starters (D6). */
	readonly overSlots: boolean;
}

/** What the club can commit to him. */
export interface Purse {
	readonly transfers: number;
	readonly wages: number;
	readonly rosterSpots: number;
	readonly wageCap: number;
	readonly transferBudget: number;
}

/** The part of a club's limits left for one player, keeping `others` more. */
export const purseOf = (
	left: ReturnType<typeof limitsLeft>,
	board: { readonly wageCap: number; readonly transferBudget: number },
	others: { readonly wages: number; readonly players: number },
): Purse => ({
	transfers: left.transfers,
	wages: min(left.wages, left.leagueWages ?? left.wages) - others.wages,
	rosterSpots: left.rosterSpots - others.players,
	wageCap: board.wageCap,
	transferBudget: board.transferBudget,
});

const broken = (
	purse: Purse,
	{ salary, fee, overSlots }: Pick<Pursuit, "salary" | "fee" | "overSlots">,
): Limit[] => [
	...(fee > purse.transfers ? (["budget"] as const) : []),
	...(salary > purse.wages ? (["cap"] as const) : []),
	...(overSlots ? (["slots"] as const) : []),
	...(purse.rosterSpots < 1 ? (["squad"] as const) : []),
];

/** Signing him for `years`, with its breakdown and the limits it breaks. */
function optionFor(
	pursuit: Pursuit,
	purse: Purse,
	years: number,
	salary = pursuit.salary,
): DecisionOption {
	const { player, need, than, age, fee, forSale, overSlots } = pursuit;
	const { wageCap, transferBudget } = purse;
	return {
		id: `${player.id}/${years}`,
		lines: signingLines({
			need,
			level: player.level,
			than,
			age,
			years,
			salary,
			fee,
			wageCap,
			transferBudget,
			forSale,
		}),
		blocked: broken(purse, { salary, fee, overSlots }),
	};
}

export const optionsFor = (pursuit: Pursuit, purse: Purse) =>
	LENGTHS.map((years) => optionFor(pursuit, purse, years));

/** Why the club makes an offer on these terms, as its fact tells it. */
export function reasonsOf(
	state: MarketState,
	pursuit: Pursuit,
	purse: Purse,
	{ salary, years }: { readonly salary: number; readonly years: number },
): ClubDecision | undefined {
	const option = optionFor(pursuit, purse, years, salary);
	const [scored] = rankOptions([option], profileOf(state, pursuit.club));
	return scored && toldDecision(scored);
}

const talksWith = (
	{ career }: MarketState,
	{ club, player }: Pursuit,
): MarketNegotiation | undefined =>
	career.market.negotiations.find(
		(offer) =>
			"player" in offer && offer.player === player.id && offer.from === club,
	);

/** What the answers so far leave on the table. */
interface Table {
	readonly fee: number;
	/** The salary he asked for in an offer of so many years. */
	readonly asked: ReadonlyMap<number, number>;
	/** The lengths he turned down at any price. */
	readonly refused: ReadonlySet<number>;
}

function heard(table: Table, years: number, offer: MarketNegotiation): Table {
	const { asks } = offer;
	if (asks?.by === "club") return { ...table, fee: asks.amount };
	if (asks)
		return { ...table, asked: new Map(table.asked).set(years, asks.amount) };
	return { ...table, refused: new Set(table.refused).add(years) };
}

/**
 * The lengths the club may offer next. Without anyone in the position it does
 * not try another once he has asked for a salary: it pays that or leaves him.
 */
function lengthsLeft({ need }: Pursuit, { asked, refused }: Table) {
	const left = LENGTHS.filter((years) => !refused.has(years));
	const answered = left.filter((years) => asked.has(years));
	return need !== "weakness" && answered.length ? answered : left;
}

/** The lengths too short to renew whoever is under contract in the club. */
const tooShort = (state: MarketState, { club, player }: Pursuit) =>
	player.team === club
		? LENGTHS.filter((years) =>
				isShortRenewal(state.season, years, contractOf(state, player.id)),
			)
		: [];

/** Where the talks start: from what is still open since another day. */
function openTable(state: MarketState, pursuit: Pursuit): Table {
	const table = {
		fee: pursuit.fee,
		asked: new Map<number, number>(),
		refused: new Set<number>(tooShort(state, pursuit)),
	};
	const offer = talksWith(state, pursuit);
	return offer?.status === "open" && offer.asks
		? heard(table, offer.years, offer)
		: table;
}

/** Whether nothing more depends on the club that offers. */
const isSettled = (offer: MarketNegotiation | undefined) =>
	offer?.status !== "open";

/**
 * Negotiates with him until he signs, somebody else has to answer, or it is no
 * longer worth it. `won` says whether the club got a yes, or the free agent's
 * interest, and `declined`, why it did not want him on the terms it could get.
 */
export function pursue(
	start: MarketState,
	pursuit: Pursuit,
	purse: Purse,
): MarketStep & {
	readonly won: boolean;
	readonly declined?: ClubDecision;
} {
	const { club, player } = pursuit;
	const profile = profileOf(start, club);
	let state = start;
	let table = openTable(start, pursuit);
	const facts: MarketStep["facts"][number][] = [];
	for (let round = 1; round <= MAX_ROUNDS; round++) {
		const { fee, asked } = table;
		const options = lengthsLeft(pursuit, table).map((years) => ({
			years,
			salary: asked.get(years) ?? pursuit.salary,
			option: optionFor({ ...pursuit, fee }, purse, years, asked.get(years)),
		}));
		const best = decide(
			options.map(({ option }) => option),
			profile,
		);
		const terms = options.find(({ option }) => option.id === best?.id);
		if (best && best.total <= 0) {
			const declined = toldDecision(best);
			return { career: state.career, facts, won: false, declined };
		}
		if (!best || !terms) break;
		const { years, salary } = terms;
		const sent = sendOffer(state, {
			from: club,
			player: player.id,
			fee,
			salary,
			years,
			decision: toldDecision(best),
		});
		if (!sent.ok) break;
		facts.push(...sent.facts);
		state = { ...state, career: sent.career };
		const offer = talksWith(state, pursuit);
		if (!offer || isSettled(offer)) {
			const won = offer?.signed === true || offer?.status === "interested";
			return { career: state.career, facts, won };
		}
		table = heard(table, years, offer);
	}
	return { career: state.career, facts, won: false };
}
