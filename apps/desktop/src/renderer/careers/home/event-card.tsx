import type { CareerOverview } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { roundText } from "../../competition/calendar/series-text";
import {
	competitionLogoId,
	competitionName,
	dayDate,
	stageLabel,
	stageRowOf,
	stageText,
} from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { TeamCrest } from "../../draft/team-crest";
import { ScoreText } from "../../score-text";
import type { EventRead } from "./event-data";
import type { Comeback } from "./home-event";
import {
	type HeroSize,
	heroColumns,
	heroPanel,
	Side,
	seriesLabel,
	Undecided,
	When,
} from "./next-series";
import { body, figure, opens, small } from "./section";

// The event the user's team is not in, in the place of its next series (plan
// 14, I2d; #2241): its next series or, once it is over, its champion.

interface EventProps {
	event: EventRead;
	home: CareerOverview;
	season: SeasonOverview;
	size: HeroSize;
	teamName: (id: string) => string;
	onOpenTeam: (team: string) => void;
	/** Opens the event at the stage shown. */
	onOpenEvent: () => void;
}

/** Nothing is being played before the first series of an event. */
function titleOf({ over, row, slots }: EventRead) {
	if (over) return "competition.champion";
	return row.status === "pending" &&
		slots.every(({ status }) => status !== "played")
		? "career.home.event.soon"
		: "career.home.event.title";
}

export function EventCard(props: EventProps) {
	const { t } = useTranslation();
	const { event, home, season, teamName } = props;
	const title = useId();
	return (
		<section
			aria-labelledby={title}
			className={cn(
				heroPanel,
				"grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-[clamp(8px,1.5vh,20px)]",
			)}
		>
			<div className="flex min-w-0 items-baseline justify-between gap-4">
				<h2
					id={title}
					className="shrink-0 font-semibold text-[clamp(15px,1.15vw,20px)] leading-tight"
				>
					{t(titleOf(event))}
				</h2>
				<p className={cn(body, "truncate text-muted leading-tight")}>
					<BackText
						back={event.back}
						year={home.year}
						season={season}
						teamName={teamName}
					/>
				</p>
			</div>
			{event.over ? <Champion {...props} /> : <Upcoming {...props} />}
		</section>
	);
}

/** When the user's team plays again, as much as is known. */
function BackText({
	back,
	year,
	season,
	teamName,
}: {
	back: Comeback;
	year: number;
	season: SeasonOverview;
	teamName: (id: string) => string;
}) {
	const { t, i18n } = useTranslation();
	if (back.kind === "event") {
		const { competition } = back.at;
		const row = stageRowOf(season, back.at);
		// The stages of the own league say more than its name.
		const event = row.name?.split
			? stageText(t, row)
			: competitionName(t, competition);
		return t("career.home.event.backIn", { event });
	}
	if (back.kind !== "series") return t(`career.home.event.${back.kind}`);
	const { day, opponent } = back.next;
	const date = new Intl.DateTimeFormat(i18n.language, {
		day: "numeric",
		month: "long",
		timeZone: "UTC",
	}).format(new Date(Date.UTC(year, 0, 1 + day)));
	return opponent
		? t("career.home.event.backAgainst", { date, team: teamName(opponent) })
		: t("career.home.event.back", { date });
}

function Upcoming({
	event: { slot, sides, standings },
	home,
	season,
	size,
	teamName,
	onOpenTeam,
	onOpenEvent,
}: EventProps) {
	const { t, i18n } = useTranslation();
	const side = (index: 0 | 1) => {
		const { id, ...read } = sides[index];
		const away = index === 1;
		if (!id)
			return (
				<Undecided away={away}>
					{t("competition.schedule.toBeDecided")}
				</Undecided>
			);
		return (
			<Side
				{...{ id, away, size, teamName }}
				table={standings}
				profile={read.profile}
				world={read.world}
				onOpen={onOpenTeam}
			/>
		);
	};
	return (
		<div className={cn("grid min-h-0 gap-3", heroColumns)}>
			{side(0)}
			<div className="relative grid has-[button:hover]:bg-surface">
				<When series={slot} home={home} season={season} />
				<button
					type="button"
					aria-label={seriesLabel(t, {
						teams: slot.teams,
						series: slot,
						year: home.year,
						season,
						teamName,
						language: i18n.language,
					})}
					onClick={onOpenEvent}
					className={cn(
						opens,
						"absolute inset-0 cursor-pointer hover:bg-transparent",
					)}
				/>
			</div>
			{side(1)}
		</div>
	);
}

/** Who won it, what it was and its final, which opens its result. */
function Champion({
	event: { competition, slot, sides, standings, row },
	home,
	size,
	teamName,
	onOpenTeam,
}: EventProps) {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const [champion, rival] = sides;
	if (!champion.id || !rival.id) return null;
	const [a = 0, b = 0] = slot.score ?? [];
	const score = [Math.max(a, b), Math.min(a, b)] as const;
	const round = roundText(t, slot);
	const name = competitionName(t, competition);
	const { split } = stageLabel(t, row);
	return (
		<div className={cn("grid min-h-0 gap-3", heroColumns)}>
			<Side
				{...{ size, teamName }}
				table={standings}
				id={champion.id}
				profile={champion.profile}
				world={champion.world}
				onOpen={onOpenTeam}
			/>
			<div className="grid content-center justify-items-center gap-[clamp(6px,1.1vh,14px)] text-center">
				<span aria-hidden="true">
					<LeagueLogo
						id={competitionLogoId(competition)}
						name={name}
						className="size-[clamp(52px,9vh,96px)]"
					/>
				</span>
				<p className={cn(body, "leading-tight")}>
					{[name, split].filter(Boolean).join(" ")}
				</p>
			</div>
			<button
				type="button"
				aria-label={t("competition.bracket.resultSpoken", {
					round,
					a: teamName(champion.id),
					b: teamName(rival.id),
					scoreA: score[0],
					scoreB: score[1],
				})}
				onClick={() =>
					void navigate({
						to: "/carrera/serie/$series",
						params: { series: slot.id },
					})
				}
				className={cn(
					opens,
					"grid cursor-pointer content-center justify-items-center gap-[clamp(6px,1.1vh,14px)] self-center justify-self-end px-[clamp(16px,2vw,40px)] py-3",
				)}
			>
				<span className={cn(small, "text-muted")}>{round}</span>
				<span className="flex items-center gap-[clamp(10px,1vw,20px)]">
					<TeamCrest
						id={champion.id}
						name={teamName(champion.id)}
						className={finalist}
					/>
					<ScoreText
						left={score[0]}
						right={score[1]}
						className={cn("text-[clamp(24px,2.5vw,48px)]", figure)}
					/>
					<TeamCrest
						id={rival.id}
						name={teamName(rival.id)}
						className={finalist}
					/>
				</span>
				<span className={cn(small, "text-muted")}>
					{dayDate(home.year, slot.day, i18n.language)}
				</span>
			</button>
		</div>
	);
}

const finalist = "h-[clamp(36px,6vh,72px)] w-[clamp(44px,4vw,80px)]";
