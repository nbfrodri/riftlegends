import {
	type CareerOffers,
	type CareerOverview,
	MAX_ROUNDS,
	type MailMessage,
	type MarketNegotiations,
} from "@rift-legends/contracts";
import { dilemmaName } from "@rift-legends/i18n";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import type { MarketTerms } from "../../market-rows";
import { useMoney } from "../../money";
import type { Cast } from "../news/news-data";
import { type Letter, someone } from "./letter";
import type { MailLinks } from "./mail-links";
import { useRequestsText } from "./requests-text";

// What each message that waits for an answer says (plan 56, X1): who, what,
// how much, and the button to where it is answered.

type MessageOf<K extends MailMessage["kind"]> = Extract<
	MailMessage,
	{ kind: K }
>;

export interface MailContext {
	readonly cast: Cast;
	readonly links: MailLinks;
	/** The user's club and the season it plays. */
	readonly home: Pick<CareerOverview, "team" | "year" | "extended">;
	/** The club they manage today: none after a sacking. */
	readonly club: string | null;
	/** What the market says of a player. */
	readonly termsOf: (player: string) => MarketTerms | undefined;
	readonly talks: MarketNegotiations;
	readonly jobs: CareerOffers;
}

const normalOf = (terms: MarketTerms | undefined, amount: number) =>
	terms?.price ? { normal: { range: terms.price, amount } } : {};

export function useWaitingLetters(context: MailContext) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const { cast, links, home, termsOf, talks, jobs } = context;
	const { teamName, nameOf } = cast;
	const requestsText = useRequestsText(nameOf);
	const mine = someone(cast, home.team);
	const contractEnd = (player: string) =>
		termsOf(player)?.contract?.untilSeason;
	const transfer = (fee: number) => ({
		value: short(fee),
		what: t("career.mail.what.transfer"),
	});

	function offers(message: MessageOf<"offers">): Letter {
		const { player, club, fee, clause } = message;
		const count = message.offers.length;
		const clubs = talks
			.filter(({ offerId }) => message.offers.some((id) => id === offerId))
			.sort((a, b) => b.fee - a.fee)
			.map((offer) => ({ club: offer.from, amount: short(offer.fee) }));
		const isSeveral = clubs.length > 1;
		const until = contractEnd(player);
		const words = { club: teamName(club), player: nameOf(player), count };
		return {
			title: t(clause ? "career.deals.clause" : "career.mail.wants", words),
			detail: clause
				? t("market.talk.cannotRefuse")
				: until === undefined
					? undefined
					: t("career.mail.contractEnds", { date: until }),
			team: home.team,
			people: [mine(player)],
			clubs: isSeveral ? clubs : [{ club }],
			...(!isSeveral && { figure: transfer(fee) }),
			...normalOf(termsOf(player), fee),
			action: {
				label: t("career.mail.open.offer", { count }),
				open: links.contract(player, message.offers[0]),
			},
		};
	}

	/** The user's offer, and how many more there can be. */
	function offeredBefore({ by, offerId }: MessageOf<"counter">) {
		const offer = talks.find((talk) => talk.offerId === offerId);
		if (!offer) return undefined;
		const before =
			by === "club"
				? t("career.mail.offered.fee", { amount: short(offer.fee) })
				: t("career.mail.offered.salary", { amount: money(offer.salary) });
		const count = MAX_ROUNDS - offer.round;
		return `${before} ${t("career.mail.rounds", { count })}`;
	}

	function counter(message: MessageOf<"counter">): Letter {
		const { by, amount, club, offerId } = message;
		const player = "player" in message ? message.player : undefined;
		const id = "player" in message ? message.player : message.staff;
		const words = {
			player: nameOf(id),
			...(club !== null && { club: teamName(club) }),
		};
		return {
			title: t(
				by === "club" ? "career.mail.asks.club" : "career.mail.asks.player",
				words,
			),
			detail: offeredBefore(message),
			team: home.team,
			people: [someone(cast, club)(id)],
			clubs: club === null || club === home.team ? [] : [{ club }],
			figure:
				by === "club"
					? transfer(amount)
					: { value: money(amount), what: t("career.mail.what.salary") },
			...(by === "club" && player && normalOf(termsOf(player), amount)),
			action: {
				label: t("career.mail.open.talk"),
				open: player ? links.contract(player, offerId) : links.talks,
			},
		};
	}

	function requests(message: MessageOf<"requests">): Letter {
		const { players } = message;
		const { title, detail } = requestsText(message);
		const [first] = players;
		const count = players.length;
		const isOnly = first !== undefined && count === 1;
		const stays =
			isOnly && home.extended?.some(({ player }) => player === first);
		const ends = new Set(players.map(contractEnd));
		const [end] = ends;
		return {
			title,
			detail: stays ? t("career.extended.detail") : detail,
			team: home.team,
			people: players.map(mine),
			clubs: [],
			...(ends.size === 1 &&
				end !== undefined && {
					figure: {
						value: String(end),
						what: t("career.mail.what.contract", { count }),
					},
				}),
			action: {
				label: t("career.mail.open.contract", { count }),
				open: isOnly ? links.contract(first) : links.contracts,
			},
		};
	}

	function bench({ club, offerId }: MessageOf<"bench">): Letter {
		const job = jobs.find((offer) => offer.offerId === offerId);
		return {
			title: t("career.mail.bench", { club: teamName(club) }),
			detail: job?.managerSacked && t("career.offers.managerSacked"),
			team: home.team,
			people: [],
			clubs: [{ club }],
			...(job && {
				figure: {
					value: t("career.fans.finish", {
						count: job.leagueRank,
						ordinal: true,
					}),
					what: t("career.mail.what.prestige", {
						competition: competitionName(t, job.competition),
					}),
				},
			}),
			action: {
				label: t("career.mail.open.offer", { count: 1 }),
				open: links.jobs,
			},
		};
	}

	/** Its text and its answers are in its card (#2090). */
	const dilemma = ({ about, situation }: MessageOf<"dilemma">): Letter => ({
		title: dilemmaName(t, situation),
		team: home.team,
		people: about.map(mine),
		clubs: [],
	});

	return (message: MailMessage): Letter => {
		switch (message.kind) {
			case "offers":
				return offers(message);
			case "counter":
				return counter(message);
			case "requests":
				return requests(message);
			case "bench":
				return bench(message);
			case "dilemma":
				return dilemma(message);
		}
	};
}
