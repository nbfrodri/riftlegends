import {
	SearchSelect,
	type SearchSelectGroup,
} from "@rift-legends/ui-kit/components/search-select";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { useContentDatabase } from "../../competition/season";
import { ClubCrest } from "./club-crest";
import { clubOf, resultsOf, wonBy } from "./from-queries";
import { HistoryBar, type HistoryViewProps } from "./history-bar";
import { useNames } from "./history-data";
import type { PastClub } from "./history-view";
import { HonoursWall } from "./honours-wall";
import { TitleCounts } from "./title-counts";

/** «Palmarés»: every title since 2011, with those of a club lit up. */
export function WallView(props: HistoryViewProps) {
	const { sessionId, titles, competitions, own, search, onSearch } = props;
	const { t } = useTranslation();
	const names = useNames(sessionId);
	const groups = useClubs(props);
	const resultOf = useMemo(() => resultsOf(names, titles), [names, titles]);
	const club = search.club ?? own ?? groups[0]?.items[0]?.value ?? "";
	const { firstSeason, season } = titles;
	const first = Math.min(titles.titles[0]?.year ?? firstSeason, firstSeason);
	return (
		<>
			<HistoryBar view="wall" onSearch={onSearch}>
				<div className="flex min-w-0 flex-1 items-center gap-4">
					<SearchSelect
						label={t("history.club")}
						searchLabel={t("history.clubSearch")}
						empty={t("database.filters.noMatch")}
						groups={groups}
						value={club}
						onChange={(next) => onSearch({ view: "wall", club: next })}
						className="w-[230px] shrink-0"
					/>
					<TitleCounts
						counts={wonBy(titles, club)}
						none={t("history.noTitles")}
						className="min-w-0"
					/>
				</div>
			</HistoryBar>
			<HonoursWall
				competitions={competitions}
				years={Array.from(
					{ length: season - first + 1 },
					(_, at) => first + at,
				)}
				careerFrom={firstSeason}
				club={club}
				resultOf={resultOf}
				onOpen={(competition, year) => onSearch({ competition, year })}
			/>
		</>
	);
}

const itemOf = (club: PastClub) => ({
	value: club.id,
	label: club.name,
	icon: <ClubCrest club={club} className="size-5" />,
});

/** The clubs of each league and then those that won something and are gone. */
function useClubs({
	sessionId,
	titles: { titles },
	competitions,
}: HistoryViewProps): SearchSelectGroup[] {
	const { t } = useTranslation();
	const names = useNames(sessionId);
	const teams = useContentDatabase(sessionId).data?.teams;
	return useMemo(() => {
		if (!teams) return [];
		const byName = (a: PastClub, b: PastClub) => a.name.localeCompare(b.name);
		const here = new Set(teams.map(({ id }) => id));
		const gone = new Map(
			titles.flatMap(({ champion }) =>
				champion && !here.has(champion.club)
					? [[champion.club, clubOf(names, champion)] as const]
					: [],
			),
		);
		const leagues = competitions.map((league) => ({
			label: league,
			icon: <LeagueLogo id={league} name={league} className="size-4" />,
			items: teams
				.filter((team) => team.league === league)
				.map(({ id, name }) => ({ id, name, team: id }))
				.sort(byName)
				.map(itemOf),
		}));
		const rest = teams.filter(
			({ league }) => !league || !competitions.includes(league),
		);
		return [
			...leagues,
			{
				...(competitions.length > 1 && { label: t("history.otherClubs") }),
				items: [
					...rest.map(({ id, name }) => ({ id, name, team: id })),
					...gone.values(),
				]
					.sort(byName)
					.map(itemOf),
			},
		].filter(({ items }) => items.length > 0);
	}, [teams, titles, competitions, names, t]);
}
