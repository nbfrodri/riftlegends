import { type CareerOverview, CONTRACT_VERSION } from "@rift-legends/contracts";
import {
	useContentDatabase,
	useSeasonOverview,
	useTeamNames,
} from "../../competition/season";
import { useCoreQuery } from "../../core";
import { useOpenDecision } from "../decision/decision";
import { useFinances } from "../finances";
import { useNews } from "../news/news-data";
import { useOffers, useWaitingMail } from "../offers";
import { useTrajectory } from "../trajectory";
import { isBracket, type Phase, seriesPhases, shownPhases } from "./home-phase";
import { careerFact, useHomeStandings, useHomeTable } from "./home-standings";
import { TOP } from "./ranking-card";

// What the career's home reads of the core (plan 14, I1).

const useCareerOverview = (session: number) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.overview",
			sessionId: session,
			params: {},
		},
		{ affectedBy: careerFact },
	);

const useManagerNews = (sessionId: number) =>
	useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "career.managerNews", sessionId, params: {} },
		{ affectedBy: () => false },
	);

/** The players and the latest series of a team, if there is one to read. */
const useTeamProfile = (sessionId: number, team: string | null | undefined) => {
	const profile = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "team.profile",
			sessionId,
			params: { team: team ?? "" },
		},
		{ affectedBy: careerFact, enabled: !!team },
	);
	return {
		data: profile.data,
		error: profile.error,
		isPending: !!team && profile.isPending,
	};
};

export type ProfileRead = ReturnType<typeof useTeamProfile>;

/** The bracket of the phase shown, if it is one. */
function useHomeBracket(session: number, shown: Phase | undefined) {
	const phase = shown && isBracket(shown.row) ? shown : undefined;
	const bracket = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "competition.bracket",
			sessionId: session,
			params: {
				competition: phase?.competition ?? "",
				stage: phase?.stage ?? "",
			},
		},
		{ enabled: phase !== undefined, affectedBy: careerFact },
	);
	return {
		phase,
		data: bracket.data,
		error: bracket.error,
		isPending: phase !== undefined && bracket.isPending,
	};
}

export function useHomeData(session: number) {
	const teamName = useTeamNames(session);
	const names = useContentDatabase(session);
	const overview = useSeasonOverview(session);
	const career = useCareerOverview(session);
	const season = overview.data;
	const home: CareerOverview | undefined = career.data ?? undefined;
	const sacked = home?.sacked;
	const club = sacked ? undefined : home;
	const series = club && season ? seriesPhases(club, season) : [];
	const phases = club ? shownPhases(club, series) : [];
	const reads = {
		bracket: useHomeBracket(session, phases[0]),
		ranking: useCoreQuery(
			{
				v: CONTRACT_VERSION,
				kind: "career.homeRanking",
				sessionId: session,
				params: { limit: TOP, rival: club?.next?.opponent ?? undefined },
			},
			{
				enabled: !!home,
				affectedBy: (fact) =>
					careerFact(fact) || fact.type === "season.created",
			},
		),
		offers: useOffers(session),
		news: useManagerNews(session),
		weekly: useNews(session),
		mail: useWaitingMail(session),
		decision: useOpenDecision(session),
		finances: useFinances(session),
		standings: useHomeStandings(session, club?.team, phases),
		/** The table the next series is in, or the one that led to its bracket. */
		table: useHomeTable(session, series),
		mine: useTeamProfile(session, club?.team),
		rival: useTeamProfile(session, club?.next?.opponent),
	};
	const trajectory = useTrajectory(session, sacked !== undefined);
	const { ranking } = reads;
	return {
		...reads,
		/** Where the two teams of the next series stand in the world. */
		places: {
			mine: ranking.data?.rows.find(({ team }) => team === home?.team)?.place,
			rival: ranking.data?.rival ?? undefined,
		},
		trajectory,
		teamName,
		/** Every player of the career, by name. */
		content: names.data,
		season,
		home,
		/** What leaves the home without anything to show. */
		error:
			career.error ??
			overview.error ??
			reads.offers.error ??
			reads.mail.error ??
			trajectory.error,
		/** Everything the home paints has arrived. */
		ready:
			!!season &&
			!!home &&
			!names.isPending &&
			!(sacked && trajectory.isPending) &&
			Object.values(reads).every(({ isPending }) => !isPending),
	};
}

export type HomeData = ReturnType<typeof useHomeData>;
