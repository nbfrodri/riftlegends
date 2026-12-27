import type { PlayerStatLine } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { DatabasePlayer } from "../database-filters";
import { type StatSeason, useStatText } from "../stat-text";
import { StatsError } from "../stats-error";
import type { StatsSource } from "../stats-queries";
import { type CardGroup, statGroups } from "./card-groups";
import { StatPickers } from "./stat-pickers";
import {
	type CardStats,
	type StatChoice,
	useCardStats,
} from "./use-card-stats";

/** What the wheel and all around it show: attributes or stats. */
export interface Chart {
	readonly kind: "attributes" | "stats";
	readonly groups: readonly CardGroup[];
	/** The value at the hub of the wheel. */
	readonly floor: number;
	readonly label: string;
	/** Names the list of the screen reader. */
	readonly reading: string;
	/** «Media de los Mid de LCK». */
	readonly against?: string | undefined;
	/** In the hub, instead of what the person does. */
	readonly hub?: ReactNode;
	/** The season and the line of the stats. */
	readonly pickers?: ReactNode;
	/** The hub in words: the drawing is hidden from the screen reader. */
	readonly summary?: string | undefined;
	/** Why something is missing. */
	readonly note?: string | undefined;
	/** Instead of the chart: it failed, or there is nothing to draw. */
	readonly instead?: ReactNode;
}

/** At the hub of the wheel of attributes: hardly anybody has less. */
export const ATTRIBUTE_FLOOR = 40;

/** Reads the stats of the card and hands them over as a chart. */
export function StatsChart({
	source,
	player,
	rival,
	choice,
	onChoose,
	onCompare,
	children,
}: {
	source: StatsSource;
	player: DatabasePlayer;
	rival: DatabasePlayer | undefined;
	choice: StatChoice;
	onChoose: (choice: StatChoice) => void;
	onCompare?: ((id: string, choice: StatChoice) => void) | undefined;
	children: (chart: Chart) => ReactNode;
}) {
	const { t, i18n } = useTranslation();
	const stats = useCardStats(source, player.id, rival?.id, choice);
	const text = useStatText(stats.season);
	const { line, otherLine, season } = stats;
	const handles = [player, ...(rival ? [rival] : [])].map(
		({ handle }) => handle,
	);
	const base = {
		kind: "stats",
		floor: 0,
		groups: [],
		label: t("database.card.stats"),
		reading: t("stats.radar.label", {
			handles: new Intl.ListFormat(i18n.language).format(handles),
		}),
		pickers: stats.seasonKnown && (
			<>
				<StatPickers stats={stats} onChoose={onChoose} />
				{onCompare && !rival && (
					<Button
						variant="secondary"
						className="py-1 text-[14px]"
						onClick={() => onCompare(player.id, { season, line })}
					>
						{t("database.tab.compare")}
					</Button>
				)}
			</>
		),
	} as const;
	if (stats.failure)
		return children({ ...base, instead: <StatsError {...stats.failure} /> });
	if (!stats.ready) return children({ ...base, instead: <span /> });
	if (!line)
		return children({
			...base,
			instead: (
				<p className="text-center text-[16px] text-muted">
					<Empty season={season} />
				</p>
			),
		});
	const missing = (of: PlayerStatLine | undefined) =>
		missingStats(of, season, text, t);
	const theirs = rival && !stats.awaitsOther && missing(otherLine);
	const summary = t("stats.summary", {
		count: line.games,
		wins: t("draft.roles.record.wins", { count: line.wins }),
	});
	return children({
		...base,
		summary,
		groups: statGroups(line, otherLine, season, text, t),
		against: isRanked(line)
			? t("card.median", {
					who: t(`market.role.${line.role}`),
					league: text.league(line.league),
				})
			: undefined,
		note:
			missing(line) ??
			(rival && theirs
				? t("draft.board.averageValue", { name: rival.handle, value: theirs })
				: undefined),
		hub: <Games line={line} summary={summary} />,
	});
}

const isRanked = ({ stats }: PlayerStatLine) =>
	Object.values(stats).some(({ percentile }) => percentile !== null);

export function missingStats(
	line: PlayerStatLine | undefined,
	season: StatSeason,
	text: ReturnType<typeof useStatText>,
	t: Translate,
) {
	if (!line) return emptyText(season, t);
	if (isRanked(line)) return undefined;
	return t("stats.radar.noPercentile", {
		reason:
			text.reason("kda", line.stats.kda, line) ?? t("stats.reason.no-data"),
	});
}

function emptyText(season: StatSeason, t: Translate) {
	return season === "previous"
		? t("stats.empty.previous")
		: t("stats.empty.season", { year: season });
}

function Empty({ season }: { season: CardStats["season"] }) {
	const { t } = useTranslation();
	return emptyText(season, t);
}

/** How many games the stats are of; the rest reads `summary`. */
function Games({ line, summary }: { line: PlayerStatLine; summary: string }) {
	const { t } = useTranslation();
	return (
		<Tooltip content={summary}>
			<span className="grid justify-items-center gap-1.5 text-[13px] text-muted leading-none">
				<span className="font-bold font-display text-[26px] text-text leading-none">
					{line.games}
				</span>
				{t("card.games", { count: line.games })}
			</span>
		</Tooltip>
	);
}
