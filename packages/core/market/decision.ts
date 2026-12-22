import {
	DECISION_FACTORS,
	type DecisionFactor,
	type LeagueRules,
	type Money,
	PLAYER_PERSONALITIES,
	type PlayerContract,
	type PlayerPersonality,
} from "@rift-legends/contracts";
import { ceilDiv, idiv, max, min } from "../math/int";
import { int } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed, idWords } from "../rng/seeds";
import { createRng } from "../rng/streams";

/** The player's prospects at a club. Levels are whole points from 0 to 100. */
interface Club {
	readonly team: string;
	readonly teamLevel: number;
	readonly titleContender: boolean;
	readonly internationalContender: boolean;
	/** Best other player at the position, or null for a vacancy. */
	readonly rivalLevel: number | null;
	readonly sameRegion: boolean;
	readonly speaksLanguage: boolean;
	readonly residency: "local" | "resident" | "import";
}

interface CurrentClub
	extends Club,
		Pick<PlayerContract, "salary" | "untilSeason"> {
	readonly yearsAtClub: number;
	readonly requestsMet: number;
}

export interface PlayerSituation {
	readonly player: PlayerContract["player"];
	readonly seed: number;
	readonly season: number;
	/** Window index in the season, 0 for the offseason. */
	readonly window: number;
	readonly level: number;
	readonly age: number;
	readonly personality: PlayerPersonality;
	/**
	 * Yearly salary his market value earns: the value times the salary share of
	 * his league (plan 30, C3), never the value itself, which is a transfer price.
	 */
	readonly fairSalary: Money;
	readonly baseThreshold: number;
	readonly current: CurrentClub | null;
}

export interface PlayerOffer extends Club {
	readonly id: string;
	readonly salary: Money;
	readonly years: number;
	readonly rules: LeagueRules;
	/**
	 * Both totals exclude this player, including on renewal, and the club's
	 * academy, which the league cap leaves out (plan 53 §4.4).
	 */
	readonly payroll: Money;
	readonly rosterSize: number;
}

function thresholdFor(situation: PlayerSituation, team: string) {
	const player = idWords(situation.player);
	const seed = deriveSeed(
		situation.seed,
		SCOPES.market,
		situation.season,
		situation.window,
		player.length,
		...player,
		...idWords(team),
	);
	return situation.baseThreshold + int(createRng(seed), -3, 3);
}

/** Offers last from one to three years (plan 17, market extension). */
const MAX_YEARS = 3;

function legalOffer(offer: PlayerOffer, ceiling: Money) {
	// The roster minimum applies at the window close, while vacancies can
	// still be filled one by one during the window. Import slots limit the
	// starters, so the lineup applies them (plan 17, market decision D6).
	return (
		Number.isSafeInteger(offer.years) &&
		offer.years > 0 &&
		offer.years <= MAX_YEARS &&
		Number.isSafeInteger(offer.salary) &&
		offer.salary >= offer.rules.minimumSalary &&
		offer.salary <= ceiling &&
		offer.rosterSize < offer.rules.maxRosterSize
	);
}

function ambition(club: Club) {
	return (
		club.teamLevel +
		(club.titleContender ? 5 : 0) +
		(club.internationalContender ? 5 : 0)
	);
}

function minutes(level: number, club: Club) {
	return club.rivalLevel === null || level >= club.rivalLevel ? 10 : -10;
}

function home(club: Club) {
	return (
		(club.sameRegion ? 4 : 0) +
		(club.speaksLanguage ? 4 : 0) -
		(club.residency === "import" ? 4 : 0)
	);
}

// Each step is 5% of the midpoint between his current and his fair salary.
// A free agent has only the fair salary as a reference. Cap the upside so
// some sporting disadvantages cannot be bought off.
function salaryScale({ current, fairSalary }: PlayerSituation) {
	const reference = max(
		1,
		current ? fairSalary + idiv(current.salary - fairSalary, 2) : fairSalary,
	);
	return {
		// Twice the reference already scores the most: 20 steps above it.
		points: (salary: Money) =>
			-ceilDiv((reference - min(salary, 2 * reference)) * 20, reference),
		minimum: (points: number) => reference + ceilDiv(points * reference, 20),
	};
}

function factors(
	situation: PlayerSituation,
	offer: PlayerOffer,
	salaryPoints: number,
): Record<DecisionFactor, number> {
	const { current } = situation;
	const remaining = current ? current.untilSeason - situation.season + 1 : 1;
	const extraYears = offer.years - remaining;
	const attachment = current ? current.yearsAtClub + current.requestsMet : 0;
	return {
		money: salaryPoints + extraYears,
		ambition: ambition(offer) - (current ? ambition(current) : 50),
		minutes:
			minutes(situation.level, offer) -
			(current ? minutes(situation.level, current) : 0),
		home: home(offer) - (current ? home(current) : 0),
		loyalty: current?.team === offer.team ? attachment : -attachment,
		stability: extraYears * (situation.age >= 25 ? 4 : -4),
	};
}

/** First legal dollar reaching the threshold, including when a weight skips it. */
function response(
	gap: number,
	weight: number,
	scale: ReturnType<typeof salaryScale>,
	salary: Money,
	ceiling: Money,
) {
	if (gap <= 0) return { answer: "accept" } as const;
	const target = scale.points(salary) + ceilDiv(gap, weight);
	if (target > scale.points(ceiling)) return { answer: "reject" } as const;
	return { answer: "counter", ask: scale.minimum(target) } as const;
}

/** Plan 17 P1–P6. Only legal offers reach the player. The threshold is
 * internal to the core; the visible explanation is the weighted components. */
export function decidePlayerOffer(
	situation: PlayerSituation,
	offer: PlayerOffer,
) {
	const ceiling =
		offer.rules.salaryCap === undefined
			? Number.MAX_SAFE_INTEGER
			: offer.rules.salaryCap - offer.payroll;
	if (!legalOffer(offer, ceiling)) return { answer: "league-rule" } as const;

	const scale = salaryScale(situation);
	const scores = factors(situation, offer, scale.points(offer.salary));
	const { weights } = PLAYER_PERSONALITIES[situation.personality];
	const components = DECISION_FACTORS.map((factor) => ({
		factor,
		weight: weights[factor],
		// Keep zero canonical even for a negative preference.
		points: scores[factor] === 0 ? 0 : scores[factor] * weights[factor],
	}));
	const utility = components.reduce((sum, c) => sum + c.points, 0);
	const threshold = thresholdFor(situation, offer.team);
	return {
		components,
		utility,
		threshold,
		...response(
			threshold - utility,
			weights.money,
			scale,
			offer.salary,
			ceiling,
		),
	};
}

/** P7. Keep each explanation in input order, even when the player stays free. */
export function chooseFreeAgentOffer(
	situation: PlayerSituation & { readonly current: null },
	offers: readonly PlayerOffer[],
) {
	const candidates: { offer: PlayerOffer; utility: number }[] = [];
	const decisions = offers.map((offer) => {
		const decision = decidePlayerOffer(situation, offer);
		if (decision.answer === "accept")
			candidates.push({ offer, utility: decision.utility });
		return { id: offer.id, ...decision };
	});
	candidates.sort(
		(a, b) =>
			b.utility - a.utility ||
			b.offer.salary - a.offer.salary ||
			Number(b.offer.sameRegion) - Number(a.offer.sameRegion) ||
			(a.offer.id < b.offer.id ? -1 : a.offer.id > b.offer.id ? 1 : 0),
	);
	return { choice: candidates[0]?.offer.id ?? null, decisions };
}
