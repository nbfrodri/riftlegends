import {
	type CareerManagerNews,
	type CareerOffers,
	type CareerOverview,
	CONTRACT_VERSION,
	type MarketNegotiations,
} from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { dayDate } from "../../competition/names";
import { useCoreQuery } from "../../core";
import { reasonKey } from "../../core/save-failed";
import { PlayerPortrait } from "../../draft/board/player-card";
import { TeamCrest } from "../../draft/team-crest";
import { useMoney } from "../../money";
import { NO_FANS, useClubFans, useFansText } from "../../fans/club-fans";
import { StandCorner } from "../../fans/stand";
import { useOpenOffers } from "../offers";
import type { HomeAlert } from "./alerts";

// Where the alerts of the career's home come from, in the order they are
// told: what waits for an answer, what went wrong and the news.

type TeamName = (id: string) => string;

const crest = "h-[clamp(26px,3.9vh,40px)] w-[clamp(28px,4.1vh,41px)]";

const useUntil = (year: number) => {
	const { t, i18n } = useTranslation();
	return (day: number) =>
		t("career.alerts.until", { date: dayDate(year, day, i18n.language) });
};

/** A player whose card is asked for, and the offer it is asked for. */
export interface PlayerCall {
	readonly player: string;
	readonly offer?: string;
	readonly trigger: HTMLElement | null;
}
type OpenPlayerCard = (call: PlayerCall) => void;

const portrait = "h-[clamp(34px,5vh,50px)] w-[clamp(28px,4.1vh,41px)]";

/** What the players of the user's club ask for (plan 17, R1 to R4; #1618). */
export function useRequestAlerts({
	requests,
	year,
	openPlayer,
}: {
	requests: CareerOverview["requests"];
	year: number;
	openPlayer: OpenPlayerCard;
}): HomeAlert[] {
	const { t } = useTranslation();
	const until = useUntil(year);
	return (requests ?? []).map((request) => ({
		key: `request-${request.player}`,
		picture: (
			<PlayerPortrait
				id={request.player}
				handle={request.handle}
				size={portrait}
			/>
		),
		text: t(`career.requests.${request.kind}`, { player: request.handle }),
		until: until(request.until),
		day: request.until,
		open: (trigger) => openPlayer({ player: request.player, trigger }),
	}));
}

/**
 * The offers that wait for the user (plan 17, U1 and U2; #1620): those for
 * their players, and theirs with a figure to give.
 */
function useDealAlerts({
	negotiations,
	team,
	year,
	teamName,
	handleOf,
	openPlayer,
}: {
	negotiations: MarketNegotiations;
	/** The user's club. */
	team: string;
	year: number;
	teamName: TeamName;
	handleOf: (player: string) => string;
	openPlayer: OpenPlayerCard;
}): HomeAlert[] {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const until = useUntil(year);
	return negotiations.flatMap((deal) => {
		if (!("player" in deal)) return [];
		const { offerId, from, to, kind, fee, asks, status, day } = deal;
		const isReceived = from !== team;
		// Nobody has to answer a clause, but it is still told.
		const isTold =
			status === "your-turn" || (isReceived && status === "waiting");
		if (!isTold) return [];
		const other = isReceived ? from : (to ?? team);
		const words = {
			club: teamName(other),
			player: handleOf(deal.player),
			amount: short(isReceived ? fee : (asks?.amount ?? 0)),
		};
		const text = () => {
			if (isReceived)
				return t(
					kind === "buyout" ? "career.deals.clause" : "career.deals.offers",
					words,
				);
			return asks?.by === "club"
				? t("career.deals.clubAsks", words)
				: t("career.deals.playerAsks", {
						...words,
						amount: money(asks?.amount ?? 0),
					});
		};
		return [
			{
				key: offerId,
				picture: (
					<span className="relative">
						<PlayerPortrait
							id={deal.player}
							handle={words.player}
							size={portrait}
						/>
						<span className="absolute -right-2 -bottom-1 bg-panel p-0.5">
							<TeamCrest id={other} name={words.club} className="size-5" />
						</span>
					</span>
				),
				text: text(),
				until: day === null ? undefined : until(day),
				day,
				open: (trigger: HTMLElement | null) =>
					openPlayer({ player: deal.player, offer: offerId, trigger }),
			},
		];
	});
}

const dayOf = ({ day }: HomeAlert) => day ?? Number.MAX_SAFE_INTEGER;

/** The user's players who now take no import slot (plan 52, #2047). */
function useResidentAlerts(
	residents: CareerOverview["residents"],
	openPlayer: OpenPlayerCard,
): HomeAlert[] {
	const { t } = useTranslation();
	return (residents ?? []).map(({ player, handle }) => ({
		key: `resident-${player}`,
		picture: <PlayerPortrait id={player} handle={handle} size={portrait} />,
		text: t("career.resident.text", { player: handle }),
		detail: t("career.resident.detail"),
		open: (trigger) => openPlayer({ player, trigger }),
	}));
}

/** The clubs that want a user who has one (plan 14 §6, C6), in one alert. */
function useOfferAlerts(
	offers: CareerOffers,
	year: number,
	teamName: TeamName,
): HomeAlert[] {
	const { t } = useTranslation();
	const until = useUntil(year);
	const open = useOpenOffers();
	const [first] = offers;
	if (!first) return [];
	const club = teamName(first.team);
	return [
		{
			key: "offers",
			picture: <TeamCrest id={first.team} name={club} className={crest} />,
			text: t("career.offers.notice", { count: offers.length, club }),
			until: until(Math.min(...offers.map(({ expires }) => expires))),
			action: { label: t("career.offers.open"), run: open ?? undefined },
		},
	];
}

/** How often the copy is asked about while it is being written. */
const WHILE_COPYING_MS = 1_000;

/**
 * A monthly copy that failed, with its reason in words, until a later one is
 * made (#1367, B4). The career keeps saving meanwhile.
 */
export function useCopyFailedAlerts(session: number): HomeAlert[] {
	const { t } = useTranslation();
	const status = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.copyStatus",
			sessionId: session,
			params: {},
		},
		{
			// Each command may reach a new month, whose copy starts after it.
			affectedBy: () => true,
			pollWhile: (view) => (view?.copying ? WHILE_COPYING_MS : false),
		},
	);
	const failed = status.data?.failed;
	if (!failed) return [];
	return [
		{
			key: "copy",
			picture: <TriangleAlert className="size-6 text-warn" />,
			text: t("career.home.copyFailed"),
			detail: `${t(reasonKey(failed))} ${t("career.home.copyFailedNext")}`,
		},
	];
}

/**
 * The sackings and takeovers of the league and of the user's former clubs
 * (plan 52, V3; #1762), until the user plays again.
 */
function useManagerAlerts(
	news: CareerManagerNews,
	teamName: TeamName,
	openTeam: (team: string) => void,
): HomeAlert[] {
	const { t } = useTranslation();
	const text = ({ team, sacked, hired }: CareerManagerNews[number]) => {
		const club = teamName(team);
		if (hired)
			return t("career.managerNews.hired", { club, hired: hired.nick });
		// One that has retired since is no longer known by name.
		return sacked
			? t("career.managerNews.sacked", { club, sacked: sacked.nick })
			: t("career.managerNews.vacant", { club });
	};
	const detail = ({ sacked, hired, former }: CareerManagerNews[number]) => {
		const replaced = hired && sacked?.nick;
		if (replaced)
			return t(
				former
					? "career.managerNews.replacesFormer"
					: "career.managerNews.replaces",
				{ sacked: replaced },
			);
		return former ? t("career.managerNews.former") : undefined;
	};
	return news.map((change) => ({
		key: `manager-${change.team}`,
		picture: (
			<TeamCrest
				id={change.team}
				name={teamName(change.team)}
				className={crest}
			/>
		),
		text: text(change),
		detail: detail(change),
		open: () => openTeam(change.team),
	}));
}

/** The club won or lost places by its fans this preseason (plan 30, U1). */
function useFansAlerts(
	session: number,
	home: CareerOverview,
	open: () => void,
): HomeAlert[] {
	const { data } = useClubFans(session, home.team, !home.sacked);
	const text = useFansText(session, data ?? NO_FANS);
	const moved = data?.preseason && data.moved;
	if (!moved || !text.climbed) return [];
	return [
		{
			key: "fans",
			picture: <StandCorner up={text.climbed > 0} />,
			text: text.news,
			detail: moved.main ? text.titleOf(moved.main) : undefined,
			open,
		},
	];
}

/** Everything the home tells, first what waits for an answer. */
export function useHomeAlerts({
	session,
	home,
	offers,
	news,
	negotiations,
	teamName,
	handleOf,
	openPlayer,
}: {
	session: number;
	home: CareerOverview;
	negotiations: MarketNegotiations;
	handleOf: (player: string) => string;
	openPlayer: OpenPlayerCard;
	offers: CareerOffers;
	news: CareerManagerNews;
	teamName: TeamName;
}): HomeAlert[] {
	const navigate = useNavigate();
	const requests = useRequestAlerts({
		requests: home.requests,
		year: home.year,
		openPlayer,
	});
	const deals = useDealAlerts({
		negotiations,
		team: home.team,
		year: home.year,
		teamName,
		handleOf,
		openPlayer,
	});
	const players = [...deals, ...requests].sort((a, b) => dayOf(a) - dayOf(b));
	// Without a club, the offers are the home itself (W2).
	const clubs = useOfferAlerts(home.sacked ? [] : offers, home.year, teamName);
	const copy = useCopyFailedAlerts(session);
	const residents = useResidentAlerts(home.residents, openPlayer);
	const managers = useManagerAlerts(
		news,
		teamName,
		(team) => void navigate({ to: "/carrera/equipo/$team", params: { team } }),
	);
	const fans = useFansAlerts(
		session,
		home,
		() => void navigate({ to: "/carrera/finanzas", search: { view: "fans" } }),
	);
	return [...players, ...fans, ...clubs, ...copy, ...residents, ...managers];
}
