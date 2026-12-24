import {
	CONTRACT_VERSION,
	HONOUR_EVENTS,
	type PastHonours,
	type PlayerPast,
	type PopularityParts,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId, competitionName } from "../competition/names";
import { useCoreQuery } from "../core";
import { StatsError } from "./stats-error";

interface CareerPlayer {
	sessionId: number;
	player: string;
}
type Titles = PastHonours["titles"];

/** A title and the awards of a competition are given when it ends. */
const finished = (fact: CoreFact) => fact.type === "competition.stageFinished";

const usePlayerHonours = ({ sessionId, player }: CareerPlayer) =>
	useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.playerHonours",
			sessionId,
			params: { player },
		},
		{ affectedBy: finished },
	);

/**
 * «Honours» on the player card in a career (plan 27, R2 and R3): the logo of
 * each competition won and how many times. Its tooltip tells the real titles
 * and those of the career apart.
 */
export function PlayerHonours(props: CareerPlayer) {
	const { t } = useTranslation();
	const headingId = useId();
	const { data, error, refetch } = usePlayerHonours(props);
	return (
		<section
			aria-labelledby={headingId}
			className="mt-[clamp(6px,1.2vh,14px)] flex flex-wrap items-center gap-x-[clamp(14px,1.6vw,20px)] text-[clamp(14px,2.1vh,17px)]"
		>
			<h3
				id={headingId}
				className="font-bold text-action uppercase tracking-wide"
			>
				{t("player.honours.title")}
			</h3>
			{error && <StatsError error={error} refetch={refetch} />}
			{data === undefined && !error && (
				<span className="text-muted">{t("draft.loading")}</span>
			)}
			{data && <Won past={data} />}
		</section>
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
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
					tabIndex={0}
					className="inline-flex flex-wrap items-center gap-x-[clamp(10px,1.2vw,16px)] font-semibold tabular-nums"
				>
					{all.length === 0 && t("player.honours.none")}
					{countsOf(all).map(([tournament, count]) => (
						<span key={tournament} className="inline-flex items-center gap-1.5">
							<LeagueLogo
								id={competitionLogoId(tournament)}
								name={competitionName(t, tournament)}
								className="size-[1.5em]"
							/>
							{count}
						</span>
					))}
				</span>
			</Tooltip>
			{career.titles.length > 0 && (
				<span className="text-muted">
					{t("player.honours.duringCount", { count: career.titles.length })}
				</span>
			)}
			{!real && (
				<span className="text-muted">{t("player.honours.unknown")}</span>
			)}
		</>
	);
}

/** How many titles of each competition: the internationals first, then the leagues won most. */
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

/** «Popularity» in a word, under the player's level in a career (plan 16, U2). */
export function PlayerPopularity(props: CareerPlayer) {
	const { t, i18n } = useTranslation();
	const { data } = usePlayerHonours(props);
	if (!data) return null;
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
		<Tooltip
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
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className="grid justify-items-center text-[clamp(13px,2vh,17px)] leading-tight"
			>
				<span className="text-muted">{title}</span>
				<span className="font-semibold">{word}</span>
			</span>
		</Tooltip>
	);
}
