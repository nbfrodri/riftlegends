import {
	CONTRACT_VERSION,
	HONOUR_EVENTS,
	type PastHonours,
	type PlayerPast,
	POPULARITY_LEVELS,
	type PopularityParts,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId, competitionName } from "../../competition/names";
import { useCoreQuery } from "../../core";
import { StatsError } from "../stats-error";

// What a player has won and how well known it makes him, in a career (plan 27,
// R2 and R3; plan 16, U2).

interface CareerPlayer {
	sessionId: number;
	player: string;
	/** Without its title and closer, between two people. */
	bare?: boolean;
}

const never = () => false;

/** The shared rule of the view says which facts change it. */
const usePast = ({ sessionId, player }: CareerPlayer) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerHonours",
			sessionId,
			params: { player },
		},
		{ affectedBy: never },
	);

/** A title over what it names; `bare`, only the latter. */
function Block({
	title,
	bare,
	children,
}: {
	title: string;
	bare: boolean | undefined;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section
			{...(bare ? { "aria-label": title } : { "aria-labelledby": id })}
			className="grid content-start gap-2.5"
		>
			{!bare && (
				<h3 id={id} className="text-[14px] text-muted leading-none">
					{title}
				</h3>
			)}
			{children}
		</section>
	);
}

/**
 * The logo of each competition won and how many times. The tooltip tells the
 * real titles and those of the career apart.
 */
export function Honours(props: CareerPlayer) {
	const { t } = useTranslation();
	const { data, error, refetch } = usePast(props);
	return (
		<Block title={t("player.honours.title")} bare={props.bare}>
			{error && (
				<StatsError error={error} refetch={refetch} inline={props.bare} />
			)}
			{data === undefined && !error && (
				<span className="text-[14px] text-muted">{t("draft.loading")}</span>
			)}
			{data && <Won past={data} />}
		</Block>
	);
}

function Won({ past: { real, career } }: { past: PlayerPast }) {
	const { t } = useTranslation();
	const wordsOf = useTitleWords();
	const partOf = (label: string, { titles, lostFinals, awards }: PastHonours) =>
		`${label}: ${t("player.honours.detail", {
			titles: wordsOf(titles),
			finals: lostFinals.length,
			awards: awards.length,
		})}`;
	const all = [...(real?.titles ?? []), ...career.titles];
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
					className="inline-flex w-fit flex-wrap items-center gap-x-3 gap-y-1.5 text-[17px] leading-none"
				>
					{all.length === 0 && (
						<span className="font-semibold text-[15px]">
							{t("player.honours.none")}
						</span>
					)}
					{countsOf(all).map(([tournament, count]) => (
						<span key={tournament} className="inline-flex items-center gap-1">
							<LeagueLogo
								id={competitionLogoId(tournament)}
								name={competitionName(t, tournament)}
								className="size-[25px]"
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

const SCALE = 10_000;
const PARTS = [
	"honours",
	"awards",
	"starterYears",
	"peakLevel",
] as const satisfies readonly (keyof PopularityParts)[];

/** A word and its step out of five; what adds it up, in the tooltip. */
export function Popularity(props: CareerPlayer) {
	const { t, i18n } = useTranslation();
	const { data, error, refetch } = usePast(props);
	// Beside the honours, their error is of both.
	if (!data)
		return error && props.bare ? (
			<StatsError error={error} refetch={refetch} inline />
		) : null;
	const { points, level, parts, starterYears, peakLevel } = data.popularity;
	const number = new Intl.NumberFormat(i18n.language);
	const title = t("player.popularity.title");
	const word = t(`player.popularity.level.${level}`);
	const total = t("player.popularity.points", {
		count: points / SCALE,
		points: number.format(points / SCALE),
	});
	const rows = PARTS.map((part) => ({
		part,
		name: t(`player.popularity.part.${part}`, {
			count: starterYears,
			level: peakLevel,
		}),
		value: number.format(parts[part] / SCALE),
	}));
	return (
		<Block title={title} bare={props.bare}>
			<Tooltip
				focusable
				heading={`${title}: ${word}`}
				content={total}
				extra={
					<span className="mt-1.5 grid grid-cols-[auto_auto] gap-x-5 gap-y-1">
						{rows.map(({ part, name, value }) => (
							<span key={part} className="contents">
								<span>{name}</span>
								<span className="text-right font-semibold tabular-nums">
									{value}
								</span>
							</span>
						))}
					</span>
				}
			>
				<span
					role="img"
					aria-label={[
						`${title}: ${word}`,
						total,
						...rows.map(({ name, value }) => `${name}: ${value}`),
					].join(". ")}
					className="grid w-fit gap-2 leading-none"
				>
					<span
						className={cn(
							"font-bold font-display tracking-heading",
							props.bare ? "text-[15px]" : "text-[17px]",
						)}
					>
						{word}
					</span>
					<span className="flex gap-[3px]">
						{POPULARITY_LEVELS.map((step, index) => (
							<span
								key={step}
								data-slot="popularity-step"
								className={cn(
									"h-[7px] w-[26px]",
									index <= POPULARITY_LEVELS.indexOf(level)
										? "bg-action"
										: "bg-line",
								)}
							/>
						))}
					</span>
				</span>
			</Tooltip>
		</Block>
	);
}
