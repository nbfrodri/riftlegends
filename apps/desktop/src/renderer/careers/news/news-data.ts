import {
	CONTRACT_VERSION,
	type ContentDatabase,
	type NewsItem,
	type NewsWeekRef,
} from "@rift-legends/contracts";
import { newsText } from "@rift-legends/i18n";
import { createContext, use, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { competitionName } from "../../competition/names";
import { useCoreQuery } from "../../core";
import type { CardPerson } from "../../database/card/person-photo";
import { useMoney } from "../../money";
import { startersOf } from "../starters";
import { storyKey } from "./kinds";

// What the screen of the news and the notice of Inicio read of the core
// (plan 22; #2044), and the names of who and what the news are about.

const noFact = () => false;

/** The news of the week `at`, or of the last one. */
export const useNews = (sessionId: number, at?: NewsWeekRef) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.news",
			sessionId,
			params: at ? { at } : {},
		},
		{ affectedBy: noFact, keepPrevious: true },
	);

export const useNewsSeason = (sessionId: number, year: number | undefined) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.newsSeason",
			sessionId,
			params: year === undefined ? {} : { year },
		},
		{ affectedBy: noFact, enabled: year !== undefined, keepPrevious: true },
	);

type Member = NonNullable<ContentDatabase["staff"]>["members"][number];

/** The name an id begins with, for someone who has left the career. */
const inId = (id: string) => id.replace(/~[0-9a-f]+$/, "");

/** The clubs and people of the career, by id. */
export function castOf(database: ContentDatabase | undefined) {
	const teams = new Map(database?.teams.map((team) => [team.id, team]));
	const players = new Map(database?.players.map((one) => [one.id, one]));
	const staff = new Map<string, Member>(
		database?.staff?.members.map((one) => [one.id, one]),
	);
	const teamName = (id: string) => teams.get(id)?.name ?? id;
	const nameOf = (id: string) =>
		players.get(id)?.handle ?? staff.get(id)?.name ?? inId(id);
	return {
		teamName,
		nameOf,
		leagueOf: (team: string) => teams.get(team)?.league,
		/** Someone in the jersey of `team`, or of their club of today. */
		person: (id: string, team?: string | null): CardPerson => {
			const club = team ?? players.get(id)?.team ?? staff.get(id)?.team ?? null;
			return {
				id,
				handle: nameOf(id),
				team: club,
				teamName: club === null ? "" : teamName(club),
			};
		},
		isPlayer: (id: string) => players.has(id),
		isStaff: (id: string) => staff.has(id),
		/** The five of a club that play. */
		lineupOf: (team: string) =>
			startersOf(
				database?.players.filter((player) => player.team === team),
			).map(({ id, role }) => ({ player: id, club: team, role })),
	};
}
export type Cast = ReturnType<typeof castOf>;

const CastContext = createContext<Cast>(castOf(undefined));
export const CastProvider = CastContext.Provider;
export const useCast = () => use(CastContext);

/** The headline of an item and the line under it, with the names of `cast`. */
export function useNewsText(cast: Cast) {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	const names = useMemo(
		() => ({
			team: cast.teamName,
			player: cast.nameOf,
			staff: cast.nameOf,
			competition: (id: string) => competitionName(t, id),
		}),
		[cast, t],
	);
	return (item: NewsItem) =>
		newsText(t, item, { ...names, money: short }, i18n.language);
}
export type NewsText = ReturnType<typeof useNewsText>;

/** The one figure of a story, in the language and the currency of the user. */
export function useStoryKey() {
	const { t, i18n } = useTranslation();
	const { short } = useMoney();
	return (item: NewsItem) =>
		storyKey(item, { t, language: i18n.language, money: short });
}
