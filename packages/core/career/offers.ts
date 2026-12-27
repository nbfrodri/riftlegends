import { clamp, idiv, min } from "../math/int";
import { int, weighted } from "../rng/helpers";
import { SCOPES } from "../rng/scopes";
import { deriveSeed } from "../rng/seeds";
import { createRng } from "../rng/streams";
import { maxOfferLevel, REPUTATION_MAX } from "./reputation";

// The offers other clubs make the manager (plan 14 §6, S4, S7 and O7 to O15).
// Pure: the dice are the `career.offers` stream, derived from the seed, the
// season and the day, and the open offers are a fold of the facts.

/** A fact before it is recorded: the dispatcher gives it its position. */
export type NewFact = Record<string, unknown> & { type: string };

type OfferKind = "preseason" | "vacancy";

/** The most offers a preseason brings. */
const MAX_PRESEASON = 3;
/** Days an offer lasts, by kind (inclusive). */
const LIFETIME = {
	preseason: [10, 20],
	vacancy: [5, 10],
} as const;

/** A club that can make an offer. */
export interface OfferClub {
	readonly id: string;
	readonly region: string;
	/** How strong it is, 0 to 10,000: the scale of a league's level. */
	readonly level: number;
	/** 1 for the top league, 2 for a second division. */
	readonly division: 1 | 2;
}

/** The clubs of a season, by their global seed (1 is the strongest). */
export function offerClubs(
	teams: readonly {
		id: string;
		region: string;
		rank: number;
		division?: 1 | 2;
	}[],
): OfferClub[] {
	return teams.map(({ id, region, rank, division }) => ({
		id,
		region,
		level: clamp(
			REPUTATION_MAX -
				(teams.length > 1
					? idiv((rank - 1) * REPUTATION_MAX, teams.length - 1)
					: 0),
			0,
			REPUTATION_MAX,
		),
		division: division ?? 1,
	}));
}

/** What `career.offerReceived` says of an offer. */
export interface OpenOffer {
	readonly offerId: string;
	readonly team: string;
	/** The day it lapses, counted from the season start. */
	readonly expires: number;
	readonly kind: OfferKind;
}

export interface Offer extends OpenOffer {
	readonly region: string;
	/** The club's working language: its region's (IDEA §7). */
	readonly language: string;
	/** In another region the user communicates worse until they learn it. */
	readonly languagePenalty: boolean;
	/** A second division club with a way up: only with promotions on (O15). */
	readonly promotion: boolean;
}

export interface OfferContext {
	readonly seed: number;
	readonly season: number;
	/** The day of the offers, counted from the season start. */
	readonly day: number;
	/** The sacking option: without it there are no offers (D2). */
	readonly enabled: boolean;
	readonly reputation: number;
	/** Days spent sacked and without a club. */
	readonly waitedDays: number;
	readonly clubs: readonly OfferClub[];
	/**
	 * The clubs that lose patience with their manager, twice as likely to offer
	 * in the preseason (D1 of plan 52, part A: a proposal the user has not
	 * decided on). Take it out and the draw is the one without them.
	 */
	readonly impatient?: ReadonlySet<string>;
	/** The club the user manages, if any. */
	readonly current: string | null;
	/** The club that just sacked the user, if any. */
	readonly previous: string | null;
	/** The region of the user's club, or of the last one. */
	readonly region: string | null;
	/** Whether the career has promotions and relegations (23-11). */
	readonly promotion: boolean;
	readonly open: readonly OpenOffer[];
}

/** The clubs that may offer: not the user's, nor the one that sacked them (O8). */
function eligible(context: OfferContext, taken: readonly string[]) {
	const out = new Set([context.current, context.previous, ...taken]);
	return context.clubs.filter(({ id }) => !out.has(id));
}

/** The clubs under the ceiling; with none, the weakest of them, so there are offers. */
function withinCeiling(clubs: readonly OfferClub[], ceiling: number) {
	const fit = clubs.filter(({ level }) => level <= ceiling);
	if (fit.length || !clubs.length) return fit;
	const weakest = clubs.reduce(
		(low, { level }) => min(low, level),
		REPUTATION_MAX,
	);
	return clubs.filter(({ level }) => level === weakest);
}

/** A club works in its region's language: new to a user from another (O14). */
export const workingLanguage = (region: string, home: string | null) => ({
	language: region,
	languagePenalty: home !== null && region !== home,
});

function offerOf(
	context: OfferContext,
	club: OfferClub,
	kind: OfferKind,
	rng: ReturnType<typeof createRng>,
): Offer {
	const [min, max] = LIFETIME[kind];
	return {
		offerId: `offer-${context.season}-${context.day}-${club.id}`,
		team: club.id,
		expires: context.day + int(rng, min, max),
		kind,
		region: club.region,
		...workingLanguage(club.region, context.region),
		promotion: context.promotion && club.division === 2,
	};
}

const streamOf = ({ seed, season, day }: OfferContext) =>
	createRng(deriveSeed(seed, SCOPES.offers, season, day));

const taken = ({ open }: OfferContext) => open.map(({ team }) => team);

/**
 * The preseason's offers, whether the user has a club or not (O7): 0 to 3,
 * drawn among the clubs that fit the reputation, the stronger the likelier.
 */
export function preseasonOffers(context: OfferContext): Offer[] {
	if (!context.enabled) return [];
	const rng = streamOf(context);
	const pool = [
		...withinCeiling(
			eligible(context, taken(context)),
			maxOfferLevel(context.reputation, context.waitedDays),
		),
		// By id: the draw must not depend on the order of the season's teams.
	].sort((a, b) => (a.id < b.id ? -1 : 1));
	const count = min(int(rng, 0, MAX_PRESEASON), pool.length);
	const offers: Offer[] = [];
	for (let n = 0; n < count; n++) {
		const [club] = pool.splice(
			weighted(
				rng,
				pool.map(
					({ id, level }) => (level + 1) * (context.impatient?.has(id) ? 2 : 1),
				),
			),
			1,
		);
		if (club) offers.push(offerOf(context, club, "preseason", rng));
	}
	return offers;
}

/**
 * The offers of the clubs that sacked their manager this day (O12): each
 * vacant club that fits the reputation offers, and only those.
 */
export function vacancyOffers(
	context: OfferContext & { readonly vacancies: readonly string[] },
): Offer[] {
	if (!context.enabled) return [];
	const rng = streamOf(context);
	const ceiling = maxOfferLevel(context.reputation, context.waitedDays);
	const free = new Set(eligible(context, taken(context)).map(({ id }) => id));
	return [...new Set(context.vacancies)]
		.filter((team) => free.has(team))
		.flatMap((team) => {
			const club = context.clubs.find(({ id }) => id === team);
			return club && club.level <= ceiling
				? [offerOf(context, club, "vacancy", rng)]
				: [];
		});
}

/** `career.offerReceived` for an offer. */
export const receivedFact = ({
	offerId,
	team,
	expires,
	kind,
}: OpenOffer): NewFact => ({
	type: "career.offerReceived",
	offerId,
	team,
	expires,
	kind,
});

/** The last day to answer an offer: it lapses as the day it expires comes. */
export const lastDayOf = ({ expires }: Pick<OpenOffer, "expires">) =>
	expires - 1;

/** `career.offerExpired` for every open offer whose day is `day` or before (O11). */
export const expiredFacts = (
	open: readonly OpenOffer[],
	day: number,
): NewFact[] =>
	open
		.filter(({ expires }) => expires <= day)
		.map(({ offerId }) => ({ type: "career.offerExpired", offerId }));

/**
 * The offers «Continuar» must stop at (C6): with a club they can be ignored
 * and lapse, so none; without one, every open offer.
 */
export const offersToAnswer = (
	open: readonly OpenOffer[],
	hasClub: boolean,
): readonly OpenOffer[] => (hasClub ? [] : open);
