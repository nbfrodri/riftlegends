import { CONTRACT_VERSION, type DraftAdvice } from "@rift-legends/contracts";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage, useCoreQuery } from "../../core";
import { Level } from "../../database/staff-person";
import { ChampionPortrait } from "../champion-portrait";
import { useMyCoach } from "../coach-control";
import { championLabel, teamName, useDraftSession } from "../session";
import { TeamCrest } from "../team-crest";
import { Factors, strongestOf } from "./factors";

export const HELP_PANEL_ID = "coach-help";

/** Reasons of each option in view (user decision, 28-12). */
const REASONS = 3;

const everyFact = () => true;

function Option(props: {
	rank: number;
	option: DraftAdvice["options"][number];
	strongest: number;
	selected: boolean;
	onSelect: (id: string) => void;
}) {
	const { options } = useDraftSession();
	const { champion, components } = props.option;
	const name = championLabel(options, champion);
	return (
		<li
			className={`press @container relative min-w-0 rounded-control border p-2.5 hover:bg-surface ${props.selected ? "border-action bg-canvas" : "border-line"}`}
		>
			{/* The button's own box covers the whole card. */}
			<button
				type="button"
				data-silent-click
				data-card-champion={champion}
				aria-keyshortcuts="I"
				aria-pressed={props.selected}
				onClick={() => props.onSelect(champion)}
				className="flex w-full cursor-pointer items-center gap-2.5 text-left @max-[260px]:gap-2 after:absolute after:inset-0 after:rounded-control focus-visible:outline-0 focus-visible:after:outline-2 focus-visible:after:outline-action"
			>
				<span className="font-bold font-display text-[22px] text-muted leading-none @max-[260px]:text-[17px]">
					{props.rank}
				</span>
				<ChampionPortrait id={champion} size="ban" />
				<strong
					className={`min-w-0 font-display text-[17px] leading-tight @max-[260px]:text-[13px] ${props.selected ? "text-action" : ""}`}
				>
					{name}
				</strong>
			</button>
			<Factors
				components={components}
				limit={REASONS}
				strongest={props.strongest}
			/>
		</li>
	);
}

/**
 * What the team's coach would do in this ban or pick (plan 59, #2140): three
 * options, best first, that the user can preview. It drops over the pool, so
 * the board never moves.
 */
export function CoachHelp(props: {
	/** The turn asked about: the answer to an earlier one is not shown. */
	step: number;
	selected: string | null;
	onSelect: (id: string) => void;
}) {
	const { t } = useTranslation();
	const id = useId();
	const { sessionId, options, view, mine, inSeason } = useDraftSession();
	const coach = useMyCoach();
	const advice = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "draft.advice", sessionId, params: {} },
		{ affectedBy: everyFact },
	);
	const current =
		advice.data?.game === view?.game && advice.data?.step === props.step
			? advice.data
			: null;
	const assistant = current?.assistant;
	const fallback = coach
		? t("draft.help.title", { coach })
		: t("draft.help.titleUnnamed");
	const strongest = strongestOf(
		current?.options.flatMap((option) => option.components) ?? [],
	);
	return (
		<section
			id={HELP_PANEL_ID}
			aria-labelledby={id}
			aria-busy={advice.isFetching}
			className="absolute inset-x-0 bottom-full z-20 max-h-[min(58vh,560px)] scroll-edge overscroll-contain border-line border-t bg-panel py-3 pr-[7px] pl-[15px] text-[13px] shadow-[0_-12px_32px_rgb(0_0_0/0.45)]"
		>
			<h3
				id={id}
				className="mb-2 flex items-center gap-2 font-bold font-display text-[17px] tracking-heading"
			>
				{mine && (
					<TeamCrest
						id={mine}
						name={teamName(options, mine)}
						className={`${assistant ? "size-8" : "size-6"} shrink-0`}
					/>
				)}
				{assistant ? (
					<span className="min-w-0 flex-1">
						{/* The name has its own line: a long one is never cut. */}
						<span className="flex justify-between gap-2 font-normal font-sans text-[13px] text-muted leading-tight tracking-normal">
							<span>{t("draft.help.assistant")}</span>{" "}
							<span>{t("draft.help.meta")}</span>
						</span>{" "}
						<span className="flex items-baseline gap-2 leading-tight">
							<span className="min-w-0 truncate">{assistant.name}</span>{" "}
							<span className="sr-only">{t("draft.coach.level")}</span>
							<Level value={assistant.level} className="shrink-0" />
						</span>
					</span>
				) : (
					<span className="truncate">
						{inSeason?.career ? t("staff.role.assistantCoach") : fallback}
					</span>
				)}
			</h3>
			{current && (
				<ol aria-labelledby={id} className="grid grid-cols-3 gap-2">
					{current.options.map((option, index) => (
						<Option
							key={option.champion}
							rank={index + 1}
							option={option}
							strongest={strongest}
							selected={option.champion === props.selected}
							onSelect={props.onSelect}
						/>
					))}
				</ol>
			)}
			{current?.options.length === 0 && (
				<p className="text-muted">{t("draft.board.noMatches")}</p>
			)}
			{advice.error && !advice.isFetching && !current && (
				<CoreErrorMessage error={advice.error} />
			)}
		</section>
	);
}
