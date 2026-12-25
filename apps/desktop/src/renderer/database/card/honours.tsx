import {
	CONTRACT_VERSION,
	HONOUR_EVENTS,
	type PastHonours,
	type PlayerPast,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId, competitionName } from "../../competition/names";
import { useCoreQuery } from "../../core";
import { StatsError } from "../stats-error";

// What a player has won, in a career (plan 27, R2 and R3).

export interface CareerPlayer {
	sessionId: number;
	player: string;
}

const never = () => false;

/** The shared rule of the view says which facts change it. */
export const usePast = ({ sessionId, player }: CareerPlayer) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerHonours",
			sessionId,
			params: { player },
		},
		{ affectedBy: never },
	);

/** Named for the screen reader: its row, or its place, tells the eye. */
export const Block = ({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) => (
	<section aria-label={title} className="grid content-start gap-2.5">
		{children}
	</section>
);

/**
 * The logo of each competition won and how many times. The tooltip tells the
 * real titles and those of the career apart.
 */
export function Honours({
	beside = false,
	...props
}: CareerPlayer & {
	/** At the end of a line that has something else: many go smaller. */
	beside?: boolean;
}) {
	const { t } = useTranslation();
	const { data, error, refetch } = usePast(props);
	return (
		<Block title={t("player.honours.title")}>
			{error && <StatsError error={error} refetch={refetch} inline />}
			{data === undefined && !error && (
				<span className="text-[14px] text-muted">{t("draft.loading")}</span>
			)}
			{data && <Won past={data} beside={beside} />}
		</Block>
	);
}

/** The kinds of title that fit in full size beside the longest word. */
const FULL_SIZE = 3;

function Won({
	past: { real, career },
	beside,
}: {
	past: PlayerPast;
	beside: boolean;
}) {
	const { t } = useTranslation();
	const wordsOf = useTitleWords();
	const partOf = (label: string, { titles, lostFinals, awards }: PastHonours) =>
		`${label}: ${t("player.honours.detail", {
			titles: wordsOf(titles),
			finals: lostFinals.length,
			awards: awards.length,
		})}`;
	const all = [...(real?.titles ?? []), ...career.titles];
	const counts = countsOf(all);
	const small = beside && counts.length > FULL_SIZE;
	const lines = [
		real
			? partOf(t("player.honours.before"), real)
			: t("player.honours.unknown"),
		partOf(t("player.honours.during"), career),
		...(real ? [t("stats.source")] : []),
	];
	return (
		<>
			<Tooltip
				focusable
				heading={t("player.honours.title")}
				extra={lines.map((line) => (
					<span key={line} className="mt-1 block">
						{line}
					</span>
				))}
			>
				<span
					role="img"
					aria-label={[`${wordsOf(all)}.`, ...lines].join(" ")}
					className={cn(
						"inline-flex w-fit flex-wrap items-center leading-none",
						small
							? "gap-x-1.5 gap-y-0.5 text-[14px]"
							: "gap-x-3 gap-y-1.5 text-[17px]",
						beside && "justify-end",
					)}
				>
					{all.length === 0 && (
						<span className="font-semibold text-[15px]">
							{t("player.honours.none")}
						</span>
					)}
					{counts.map(([tournament, count]) => (
						<span
							key={tournament}
							data-slot="honour"
							className={cn(
								"inline-flex items-center",
								small ? "gap-0.5" : "gap-1",
							)}
						>
							<LeagueLogo
								id={competitionLogoId(tournament)}
								name={competitionName(t, tournament)}
								className={small ? "size-[17px]" : "size-[25px]"}
							/>
							<span className="font-bold font-display tabular-nums">
								{count}
							</span>
						</span>
					))}
				</span>
			</Tooltip>
			{!real && (
				<span className="text-[13px] text-muted leading-tight">
					{t("player.honours.unknown")}
				</span>
			)}
		</>
	);
}

type Titles = PastHonours["titles"];

/** The internationals first, then the leagues won most. */
function countsOf(titles: Titles): [tournament: string, count: number][] {
	return HONOUR_EVENTS.flatMap((event) => {
		const counts = new Map<string, number>();
		for (const title of titles)
			if (title.event === event)
				counts.set(title.tournament, (counts.get(title.tournament) ?? 0) + 1);
		return [...counts].sort(([, a], [, b]) => b - a);
	});
}

/** «6 Worlds, 2 MSI and 10 LCK», the logos in words. */
function useTitleWords() {
	const { t, i18n } = useTranslation();
	return (titles: Titles) =>
		titles.length === 0
			? t("player.honours.none")
			: new Intl.ListFormat(i18n.language).format(
					countsOf(titles).map(([tournament, count]) =>
						t("player.honours.count", {
							count,
							tournament: competitionName(t, tournament),
						}),
					),
				);
}
