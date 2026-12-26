import {
	type CareerManagerNews,
	type CareerNews,
	type CareerOffers,
	type CareerOverview,
	CONTRACT_VERSION,
	type ContentDatabase,
	type MarketNegotiations,
} from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../../core";
import { reasonKey } from "../../core/save-failed";
import { TeamCrest } from "../../draft/team-crest";
import { NO_FANS, useClubFans, useFansText } from "../../fans/club-fans";
import { StandCorner } from "../../fans/stand";
import { useUntil } from "../../market/window-text";
import { useOpenOffers } from "../offers";
import type { HomeAlert } from "./alerts";
import { useNewsAlerts } from "./news-alert";
import { usePlacesAlerts } from "./places-alert";
import {
	type OpenPlayerCard,
	type TeamName,
	useExtensionAlerts,
	usePlayerAlerts,
	useResidentAlerts,
} from "./player-alerts";

// Where the alerts of the career's home come from, in the order they are
// told: what waits for an answer, what went wrong and the news.

const crest = "h-[clamp(26px,3.9vh,40px)] w-[clamp(28px,4.1vh,41px)]";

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
	weekly,
	content,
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
	/** The news of the last week. */
	weekly: CareerNews | null | undefined;
	content: ContentDatabase | undefined;
	teamName: TeamName;
}): HomeAlert[] {
	const navigate = useNavigate();
	const players = usePlayerAlerts({
		negotiations,
		home,
		teamName,
		handleOf,
		openPlayer,
	});
	// Without a club, the offers are the home itself (W2).
	const clubs = useOfferAlerts(home.sacked ? [] : offers, home.year, teamName);
	const copy = useCopyFailedAlerts(session);
	const extended = useExtensionAlerts(home, openPlayer);
	const places = usePlacesAlerts(session, home, teamName);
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
	const story = useNewsAlerts({ session, news: weekly, content });
	return [
		...players,
		...fans,
		...clubs,
		...copy,
		...extended,
		...places,
		...residents,
		...story,
		...managers,
	];
}
