import type { BracketView } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { Check, type LucideIcon, Trophy, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
	bracketLabels,
	matchName,
	originText,
} from "../../competition/bracket/bracket-labels";
import { stageLabel, stageRowOf } from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { CoreErrorMessage } from "../../core";
import { TeamCrest } from "../../draft/team-crest";
import { ScoreText } from "../../score-text";
import type { HomeData } from "./home-data";
import type { Phase } from "./home-phase";
import { HomeSection, opens, rowTone, small } from "./section";

// The team's way through a bracket (plan 14, I2; #2232): what it played, what
// comes next and where each result leads.

type Match = BracketView["matches"][number];
type Labels = ReturnType<typeof bracketLabels>;

/** Rows of played series that fit next to the board; more go two by two. */
const ROWS = 3;

/** The series of the same bracket a result sends the team to, if any. */
function nextMatch(
	matches: readonly Match[],
	match: Match,
	team: string,
	won: boolean,
) {
	// Both finals name the same sources: only a win from below forces the reset.
	if (match.side === "final")
		return won === (match.teamB === team)
			? matches.find(({ side }) => side === "reset")
			: undefined;
	return matches.find(({ from }) =>
		from.some(
			(slot) =>
				slot.kind === (won ? "winner" : "loser") && slot.match === match.id,
		),
	);
}

interface Way {
	matches: readonly Match[];
	labels: Labels;
	phase: Phase;
	season: SeasonOverview;
	team: string;
}

/** What a result gives the team: another series, another stage or an end. */
function outcomeOf(
	t: Translate,
	{ matches, labels, phase, season, team }: Way,
	match: Match,
	won: boolean,
): { text: string; Icon?: LucideIcon; tone?: string } {
	const following = nextMatch(matches, match, team, won);
	if (following) return { text: matchName(t, labels, following.id) };
	const { competition, closes } = phase;
	const stage = match.exits?.[won ? "winner" : "loser"];
	if (stage)
		return {
			text: stageLabel(t, stageRowOf(season, { competition, stage })).stage,
		};
	// Only what closes its split is won: a series that leads nowhere before that
	// orders teams that are out. One that ends below, as the Road to MSI, has no
	// champion.
	const last = matches.at(-1);
	const title = closes && last?.side !== "lower";
	if (won && closes)
		return title
			? { text: t("competition.champion"), Icon: Trophy, tone: "text-good" }
			: { text: t("career.home.stageWon"), Icon: Check, tone: "text-good" };
	const final =
		match === last || match.side === "final" || match.side === "reset";
	return {
		text: t(
			title && final
				? "career.home.runnerUp"
				: "competition.standings.eliminated",
		),
		Icon: X,
		tone: "text-bad",
	};
}

export function HomeBracket({
	read: { phase, data, error },
	season,
	team,
	teamName,
}: {
	read: HomeData["bracket"];
	season: SeasonOverview;
	team: string;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	if (error) return <CoreErrorMessage error={error} />;
	if (!phase) return null;
	const { competition, row } = phase;
	const open = () =>
		void navigate({
			to: "/carrera/competicion/$competition",
			params: { competition },
			search: { stage: row.stage, view: "bracket" },
		});
	const matches = data?.matches ?? [];
	const way = { matches, labels: bracketLabels(matches), phase, season, team };
	const own = matches.filter(
		({ status, teamA, teamB }) =>
			status !== "skipped" && (teamA === team || teamB === team),
	);
	const played = own.filter(({ status }) => status === "done");
	const next = own.find(({ status }) => status !== "done");
	const last = played.at(-1);
	return (
		<HomeSection
			title={stageLabel(t, row).stage}
			side={
				<button
					type="button"
					className={cn(
						opens,
						small,
						"ms-auto shrink-0 cursor-pointer text-action",
					)}
					onClick={open}
				>
					{t("career.home.viewBracket")}
				</button>
			}
		>
			<div className="flex min-h-0 flex-1 flex-col gap-px">
				{played.length > 0 && (
					<ul
						className={cn(
							"grid flex-1 auto-rows-fr gap-px",
							played.length > ROWS && "grid-cols-2",
						)}
					>
						{played.map((match) => (
							<Played
								key={match.id}
								match={match}
								way={way}
								short={played.length > ROWS}
								teamName={teamName}
							/>
						))}
					</ul>
				)}
				{next ? (
					<Upcoming match={next} way={way} teamName={teamName} open={open} />
				) : (
					last && (
						<p
							className={cn(
								rowTone(true),
								"grid shrink-0 grow content-center px-3 py-1.5",
							)}
						>
							<Outcome {...outcomeOf(t, way, last, last.winner === team)} />
						</p>
					)
				)}
			</div>
		</HomeSection>
	);
}

/** The team against its rival, the team first wherever the bracket has it. */
function sidesOf({ teamA, teamB, score }: Match, team: string) {
	const [a, b] = score ?? [0, 0];
	return teamA === team
		? { rival: teamB, from: 1 as const, score: [a, b] as const }
		: { rival: teamA, from: 0 as const, score: [b, a] as const };
}

/** A series already played, which opens its result. */
function Played({
	match,
	way: { labels, team },
	short,
	teamName,
}: {
	match: Match;
	way: Way;
	/** The round as its code: two series share the row. */
	short: boolean;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const { series } = match;
	const { rival, score } = sidesOf(match, team);
	if (!rival || !series) return null;
	const round = matchName(t, labels, match.id);
	const result = t("competition.bracket.resultSpoken", {
		round,
		a: teamName(team),
		b: teamName(rival),
		scoreA: score[0],
		scoreB: score[1],
	});
	return (
		<li className="grid min-w-0">
			<Tooltip content={result}>
				<button
					type="button"
					aria-label={result}
					className={cn(
						opens,
						rowTone(false),
						"flex min-w-0 cursor-pointer items-center justify-between gap-2 bg-panel px-3 py-1",
					)}
					onClick={() =>
						void navigate({ to: "/carrera/serie/$series", params: { series } })
					}
				>
					<span className={cn(small, "truncate text-muted")}>
						{short ? labels.get(match.id)?.code : round}
					</span>
					<span className="flex shrink-0 items-center gap-2">
						<ScoreText left={score[0]} right={score[1]} />
						<TeamCrest id={rival} name={teamName(rival)} className={crest} />
					</span>
				</button>
			</Tooltip>
		</li>
	);
}

const crest = "h-[clamp(18px,2.8vh,28px)] w-[clamp(24px,2vw,36px)]";

/** The next series: its rival, or where it comes from, and what is at stake. */
function Upcoming({
	match,
	way,
	teamName,
	open,
}: {
	match: Match;
	way: Way;
	teamName: (id: string) => string;
	open: () => void;
}) {
	const { t } = useTranslation();
	const { labels, team } = way;
	const { rival, from } = sidesOf(match, team);
	const round = matchName(t, labels, match.id);
	const unknown = t("competition.schedule.toBeDecided");
	const versus = t("competition.bracket.versus", {
		round,
		a: teamName(team),
		b: rival ? teamName(rival) : unknown,
	});
	const origin = rival ? "" : originText(t, labels, match.from[from], false);
	return (
		<Tooltip heading={versus} content={origin || undefined}>
			<button
				type="button"
				onClick={open}
				className={cn(
					opens,
					rowTone(true),
					"grid grow cursor-pointer content-center gap-1.5 px-3 py-1.5 text-left leading-tight",
				)}
			>
				<span className="sr-only">
					{versus}
					{origin && `, ${origin}`}
				</span>
				<span
					aria-hidden="true"
					className="flex min-w-0 items-center justify-between gap-2"
				>
					<span className="truncate">{round}</span>
					{rival ? (
						<TeamCrest
							id={rival}
							name={teamName(rival)}
							className={cn(crest, "shrink-0")}
						/>
					) : (
						<span className={cn(small, "shrink-0 font-normal text-muted")}>
							{unknown}
						</span>
					)}
				</span>
				<span
					className={cn(
						small,
						"grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 font-normal",
					)}
				>
					<span className="text-muted">{t("career.home.ifWin")}</span>
					<Outcome {...outcomeOf(t, way, match, true)} />
					<span className="text-muted">{t("career.home.ifLose")}</span>
					<Outcome {...outcomeOf(t, way, match, false)} />
				</span>
			</button>
		</Tooltip>
	);
}

/** Where a result leads: its icon only at an end, good or bad. */
function Outcome({ text, Icon, tone }: ReturnType<typeof outcomeOf>) {
	return (
		<span className={cn("flex min-w-0 items-center gap-1.5", tone)}>
			{Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
			<span className="truncate">{text}</span>
		</span>
	);
}
