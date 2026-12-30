import type { CareerBoard } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, TriangleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { levelColor, levelFill } from "../level-scale";
import { percent, trustLevel } from "./board-trust";
import { Meter } from "./meter";
import { verdictName } from "./objective-text";

// How much a board trusts its manager, in one line (plan 52, part A): on the
// club's page and in its offers. The verdicts that count go in the tooltip.

/** The verdicts that count, in words, oldest first. */
const spokenVerdicts = (t: Translate, { steps }: CareerBoard) =>
	steps.flatMap(({ season, objectives }) =>
		objectives.map(
			({ id, met, grade }) =>
				`${verdictName(t, id)} ${season}: ${[
					t(`career.home.status.${met ? "met" : "missed"}`),
					grade && t(`career.home.grade.${grade}`),
				]
					.filter(Boolean)
					.join(", ")}`,
		),
	);

const dangerWhy = ({ nextMissSacks }: CareerBoard, mine: boolean) => {
	if (!nextMissSacks) return "career.clubTrust.dangerWhy";
	return mine
		? "career.clubTrust.nextMissMine"
		: "career.clubTrust.nextMissWhy";
};

/** What the board may do next, if the trust alone does not say it. */
function warningOf(
	t: Translate,
	board: CareerBoard,
	mine: boolean,
): { mark?: string; why: string } | null {
	if (board.protected)
		return {
			mark: t("career.clubTrust.newcomer"),
			why: mine
				? t("career.trust.protected")
				: t("career.clubTrust.newcomerWhy"),
		};
	if (board.inDanger)
		return {
			mark: t("career.clubTrust.danger"),
			why: t(dangerWhy(board, mine)),
		};
	return trustLevel(board.trust) === "low"
		? { why: t(`career.clubTrust.${mine ? "lowMine" : "lowWhy"}`) }
		: null;
}

export function ClubTrust({
	board,
	mine = false,
	className,
}: {
	board: CareerBoard;
	/** The user's own board. */
	mine?: boolean;
	className?: string;
}) {
	const { t } = useTranslation();
	const level = trustLevel(board.trust);
	const word = t(`career.trust.level.${level}`);
	const value = t("career.trust.percent", { percent: percent(board.trust) });
	const verdicts = spokenVerdicts(t, board);
	const warning = warningOf(t, board, mine);
	const none = verdicts.length === 0 && !warning && t("career.trust.none");
	const spoken = [
		`${word}, ${value}`,
		warning?.mark,
		warning?.why,
		...verdicts,
		none,
	]
		.filter((text) => !!text)
		.map((text) => (`${text}`.endsWith(".") ? text : `${text}.`))
		.join(" ");
	return (
		<Tooltip
			heading={`${word}, ${value}`}
			content={warning?.why ?? (none || undefined)}
			side="bottom"
			extra={verdicts.length > 0 && <Verdicts steps={board.steps} />}
		>
			<div
				role="img"
				aria-label={spoken}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className={cn(
					"inline-flex items-center gap-2.5 whitespace-nowrap outline-offset-4 focus-visible:outline-2 focus-visible:outline-action",
					className,
				)}
			>
				<span className="flex w-16 shrink-0">
					<Meter
						label={word}
						value={board.trust}
						text={value}
						fill={levelFill[level]}
					/>
				</span>
				<span className={cn("font-semibold", levelColor[level])}>{word}</span>
				{warning?.mark &&
					(board.inDanger ? (
						<span className="inline-flex items-center gap-1.5 border border-bad px-1.5 py-0.5 font-bold text-[13px] text-bad leading-none">
							<TriangleAlert aria-hidden="true" className="size-3.5" />
							{warning.mark}
						</span>
					) : (
						<span className="text-[13px] text-muted">{warning.mark}</span>
					))}
			</div>
		</Tooltip>
	);
}

/** A row per objective and a column per season, each with its mark. */
function Verdicts({ steps }: Pick<CareerBoard, "steps">) {
	const { t } = useTranslation();
	const ids = new Set(
		steps.flatMap(({ objectives }) => objectives.map(({ id }) => id)),
	);
	return (
		<span
			className="mt-1.5 grid items-center gap-x-4 gap-y-1"
			style={{ gridTemplateColumns: `1fr repeat(${steps.length}, auto)` }}
		>
			<span />
			{steps.map(({ season }) => (
				<span key={season} className="font-semibold text-muted tabular-nums">
					{season}
				</span>
			))}
			{[...ids].map((id) => (
				<span key={id} className="contents">
					<span>{verdictName(t, id)}</span>
					{steps.map(({ season, objectives }) => (
						<Mark
							key={season}
							verdict={objectives.find((objective) => objective.id === id)}
						/>
					))}
				</span>
			))}
		</span>
	);
}

/** Nothing for an objective the season does not have, or not yet. */
function Mark({
	verdict,
}: {
	verdict: CareerBoard["steps"][number]["objectives"][number] | undefined;
}) {
	const { t } = useTranslation();
	if (!verdict) return <span />;
	const { met, grade } = verdict;
	const Icon = met ? Check : X;
	return (
		<span className="inline-flex items-center gap-1 justify-self-center">
			<Icon
				aria-hidden="true"
				className={cn("size-4", met ? "text-good" : "text-bad")}
				strokeWidth={3}
			/>
			{grade && (
				<span className="text-muted">{t(`career.home.grade.${grade}`)}</span>
			)}
		</span>
	);
}
