import {
	type CareerManagerNews,
	type CareerNews,
	type CareerOverview,
	CONTRACT_VERSION,
	type ContentDatabase,
	type OpenDilemma,
	type WaitingMail,
} from "@rift-legends/contracts";
import { useNavigate } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useCoreQuery } from "../../core";
import { reasonKey } from "../../core/save-failed";
import { TeamCrest } from "../../draft/team-crest";
import { NO_FANS, useClubFans, useFansText } from "../../fans/club-fans";
import { StandCorner } from "../../fans/stand";
import type { HomeAlert } from "./alerts";
import { useMailAlerts } from "./mail-alerts";
import { useNewsAlerts } from "./news-alert";
import { usePlacesAlerts } from "./places-alert";
import {
	crest,
	type OpenPlayerCard,
	type TeamName,
	useExtensionAlerts,
	useResidentAlerts,
} from "./player-alerts";

// Where the alerts of the career's home come from, in the order they are
// told: what went wrong, what waits for an answer and the news.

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
	const enabled = !home.sacked && home.preseason;
	const { data } = useClubFans(session, home.team, enabled);
	const text = useFansText(session, data ?? NO_FANS);
	const moved = enabled && data?.preseason && data.moved;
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

/**
 * Everything the home tells: a warning of the app first, which has no other
 * place (plan 56, N3), and then what waits for an answer.
 */
export function useHomeAlerts({
	session,
	home,
	mail,
	news,
	weekly,
	question,
	content,
	teamName,
	nameOf,
	openPlayer,
}: {
	session: number;
	home: CareerOverview;
	/** What waits for the user's answer. */
	mail: WaitingMail;
	nameOf: (person: string) => string;
	openPlayer: OpenPlayerCard;
	news: CareerManagerNews;
	/** The news of the last week. */
	weekly: CareerNews | null | undefined;
	/** The decision that waits for an answer, if any. */
	question: OpenDilemma | null | undefined;
	content: ContentDatabase | undefined;
	teamName: TeamName;
}): HomeAlert[] {
	const navigate = useNavigate();
	// Without a club, the offers are the home itself (W2).
	const waiting = home.sacked ? [] : mail;
	const answers = useMailAlerts(waiting, {
		home,
		teamName,
		nameOf,
	});
	const copy = useCopyFailedAlerts(session);
	const extended = useExtensionAlerts(home, waiting, openPlayer);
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
	const story = useNewsAlerts({ session, news: weekly, question, content });
	return [
		...copy,
		...answers,
		...fans,
		...extended,
		...places,
		...residents,
		...story,
		...managers,
	];
}
