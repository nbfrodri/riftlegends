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

/** What a club offers anyone. Levels are whole points from 0 to 100. */
export interface Prospects {
	readonly team: string;
	readonly teamLevel: number;
	readonly titleContender: boolean;
	readonly internationalContender: boolean;
	readonly sameRegion: boolean;
	readonly speaksLanguage: boolean;
}

/** The player's prospects at a club. */
export interface Club extends Prospects {
	/** Best other player at the position, or null for a vacancy. */
	readonly rivalLevel: number | null;
	readonly residency: "local" | "resident" | "import";
}

/** The contract someone has now. */
export interface Employment
	extends Pick<PlayerContract, "salary" | "untilSeason"> {
	readonly yearsAtClub: number;
}

interface CurrentClub extends Club, Employment {
	readonly requestsMet: number;
}

/** What the answer reads of anyone, player or staff. */
export interface Situation {
	readonly seed: number;
	readonly season: number;
	/** Window index in the season, 0 for the offseason. */
	readonly window: number;
	readonly age: number;
	readonly baseThreshold: number;
}

export interface PlayerSituation extends Situation {
	readonly player: PlayerContract["player"];
	readonly level: number;
	readonly personality: PlayerPersonality;
	/**
	 * Yearly salary his market value earns: the value times the salary share of
	 * his league (plan 30, C3), never the value itself, which is a transfer price.
	 */
	readonly fairSalary: Money;
	readonly current: CurrentClub | null;
}

export interface Terms {
	readonly salary: Money;
	readonly years: number;
}

export interface PlayerOffer extends Club, Terms {
	readonly id: string;
	readonly rules: Pick<
		LeagueRules,
		"minimumSalary" | "salaryCap" | "maxRosterSize"
	>;
	/**
	 * Both totals exclude this player, including on renewal, and the club's
	 * academy, which the league cap leaves out (plan 53 §4.4).
	 */
	readonly payroll: Money;
	readonly rosterSize: number;
}

function thresholdFor(situation: Situation, person: string, team: string) {
	const words = idWords(person);
	const seed = deriveSeed(
		situation.seed,
		SCOPES.market,
		situation.season,
		situation.window,
		words.length,
		...words,
		...idWords(team),
	);
	return situation.baseThreshold + int(createRng(seed), -3, 3);
}

/** Offers last from one to three years (plan 17, market extension). */
const MAX_YEARS = 3;

/** What is left under the league's cap for one salary. */
export const capRoom = (salaryCap: Money | undefined, payroll: Money) =>
	salaryCap === undefined ? Number.MAX_SAFE_INTEGER : salaryCap - payroll;

export const legalTerms = (
	{ salary, years }: Terms,
	minimum: Money,
	ceiling: Money,
) =>
	Number.isSafeInteger(years) &&
	years > 0 &&
	years <= MAX_YEARS &&
	Number.isSafeInteger(salary) &&
	salary >= minimum &&
	salary <= ceiling;

function ambition(club: Prospects) {
	return (
		club.teamLevel +
		(club.titleContender ? 5 : 0) +
		(club.internationalContender ? 5 : 0)
	);
}

function minutes(level: number, club: Club) {
	return club.rivalLevel === null || level >= club.rivalLevel ? 10 : -10;
}

function home(club: Prospects) {
	return (club.sameRegion ? 4 : 0) + (club.speaksLanguage ? 4 : 0);
}

const importCost = (club: Club) => (club.residency === "import" ? -4 : 0);

// Each step is 5% of the midpoint between the current and the fair salary.
// A free agent has only the fair salary as a reference. Cap the upside so
// some sporting disadvantages cannot be bought off.
function salaryScale(fairSalary: Money, current: Employment | null) {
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

/** Whether someone of `age` likes a longer contract; younger, a shorter one. */
export const prefersLong = (age: number) => age >= 25;

/** Points of each factor before the salary; `own` is what each kind adds. */
export function factors(
	situation: Pick<Situation, "season" | "age">,
	offer: Prospects & Terms,
	current: (Prospects & Employment) | null,
	own: Readonly<Record<"minutes" | "home" | "loyalty", number>>,
): Record<DecisionFactor, number> {
	const remaining = current ? current.untilSeason - situation.season + 1 : 1;
	const extraYears = offer.years - remaining;
	const attachment = (current?.yearsAtClub ?? 0) + own.loyalty;
	return {
		money: extraYears,
		ambition: ambition(offer) - (current ? ambition(current) : 50),
		minutes: own.minutes,
		home: home(offer) - (current ? home(current) : 0) + own.home,
		loyalty: current?.team === offer.team ? attachment : -attachment,
		stability: extraYears * (prefersLong(situation.age) ? 4 : -4),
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

/** What weighs in an answer: its explanation, without what it has to reach. */
interface Weighed {
	readonly salary: Money;
	readonly fairSalary: Money;
	readonly current: Employment | null;
	/** From `factors`, before the salary. */
	readonly scores: Readonly<Record<DecisionFactor, number>>;
	readonly weights: Readonly<Record<DecisionFactor, number>>;
}

function componentsOf({
	salary,
	fairSalary,
	current,
	scores,
	weights,
}: Weighed) {
	const scale = salaryScale(fairSalary, current);
	return DECISION_FACTORS.map((factor) => {
		const score =
			scores[factor] + (factor === "money" ? scale.points(salary) : 0);
		return {
			factor,
			weight: weights[factor],
			// Keep zero canonical even for a negative preference.
			points: score === 0 ? 0 : score * weights[factor],
		};
	});
}

/**
 * The answer to a legal offer, the same for players and staff (plan 29, R4).
 * The threshold is internal to the core; the visible explanation is the
 * weighted components.
 */
export function answerOffer(
	input: Weighed & {
		readonly situation: Situation;
		readonly person: string;
		readonly team: string;
		/** The highest salary the league allows. */
		readonly ceiling: Money;
	},
) {
	const components = componentsOf(input);
	const utility = components.reduce((sum, c) => sum + c.points, 0);
	const threshold = thresholdFor(input.situation, input.person, input.team);
	return {
		components,
		utility,
		threshold,
		...response(
			threshold - utility,
			input.weights.money,
			salaryScale(input.fairSalary, input.current),
			input.salary,
			input.ceiling,
		),
	};
}

/** What `offer` has for and against for him, whatever the league allows. */
function weighedBy(
	{ level, fairSalary, personality, ...situation }: PlayerSituation,
	offer: Club & Terms,
): Weighed {
	const { current } = situation;
	return {
		salary: offer.salary,
		fairSalary,
		current,
		scores: factors(situation, offer, current, {
			minutes: minutes(level, offer) - (current ? minutes(level, current) : 0),
			home: importCost(offer) - (current ? importCost(current) : 0),
			loyalty: current?.requestsMet ?? 0,
		}),
		weights: PLAYER_PERSONALITIES[personality].weights,
	};
}

/** The components of his answer to `offer`, without the answer (#1885). */
export const playerComponents = (
	situation: PlayerSituation,
	offer: Club & Terms,
) => componentsOf(weighedBy(situation, offer));

/** Plan 17 P1–P6. Only legal offers reach the player. */
export function decidePlayerOffer(
	situation: PlayerSituation,
	offer: PlayerOffer,
) {
	const { rules } = offer;
	const ceiling = capRoom(rules.salaryCap, offer.payroll);
	// The roster minimum applies at the window close, while vacancies can
	// still be filled one by one during the window. Import slots limit the
	// starters, so the lineup applies them (plan 17, market decision D6).
	if (
		!legalTerms(offer, rules.minimumSalary, ceiling) ||
		offer.rosterSize >= rules.maxRosterSize
	)
		return { answer: "league-rule" } as const;

	return answerOffer({
		...weighedBy(situation, offer),
		situation,
		person: situation.player,
		team: offer.team,
		ceiling,
	});
}

interface Candidate {
	readonly id: string;
	readonly utility: number;
	readonly offer: Pick<PlayerOffer, "salary" | "sameRegion">;
}

/** The offer a free person takes among those good enough, or null (P7). */
export const bestOffer = (candidates: readonly Candidate[]) =>
	[...candidates].sort(
		(a, b) =>
			b.utility - a.utility ||
			b.offer.salary - a.offer.salary ||
			Number(b.offer.sameRegion) - Number(a.offer.sameRegion) ||
			(a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	)[0]?.id ?? null;

/**
 * P7. Keep each explanation in input order, even when the player stays free.
 * An offer from another league brings its own `window` index.
 */
export function chooseFreeAgentOffer(
	situation: PlayerSituation & { readonly current: null },
	offers: readonly (PlayerOffer & { readonly window?: number })[],
) {
	const candidates: Candidate[] = [];
	const decisions = offers.map((offer) => {
		const { window = situation.window } = offer;
		const decision = decidePlayerOffer({ ...situation, window }, offer);
		if (decision.answer === "accept")
			candidates.push({ id: offer.id, offer, utility: decision.utility });
		return { id: offer.id, ...decision };
	});
	return { choice: bestOffer(candidates), decisions };
}
