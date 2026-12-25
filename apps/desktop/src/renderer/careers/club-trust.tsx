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

/** The verdicts that count, oldest first. */
const verdictsOf = (t: Translate, { steps }: CareerBoard) =>
	steps.flatMap(({ season, objectives }) =>
		objectives.map(({ id, met }) => ({
			key: `${season} ${id}`,
			name: `${verdictName(t, id)} ${season}`,
			met,
			status: t(`career.home.status.${met ? "met" : "missed"}`),
		})),
	);

/** What the board may do next, if the trust alone does not say it. */
function warningOf(t: Translate, board: CareerBoard, mine: boolean) {
	if (board.protected)
		return {
			mark: t("career.clubTrust.newcomer"),
			why: mine
				? t("career.trust.protected")
				: t("career.clubTrust.newcomerWhy"),
		};
	return board.inDanger
		? {
				mark: t("career.clubTrust.danger"),
				why: t("career.clubTrust.dangerWhy"),
			}
		: null;
}

export function ClubTrust({
	board,
	mine = false,
}: {
	board: CareerBoard;
	/** The user's own board. */
	mine?: boolean;
}) {
	const { t } = useTranslation();
	const level = trustLevel(board.trust);
	const word = t(`career.trust.level.${level}`);
	const value = t("career.trust.percent", { percent: percent(board.trust) });
	const verdicts = verdictsOf(t, board);
	const warning = warningOf(t, board, mine);
	const none = verdicts.length === 0 && !warning && t("career.trust.none");
	const spoken = [
		`${word}, ${value}`,
		warning?.mark,
		warning?.why,
		...verdicts.map(({ name, status }) => `${name}: ${status}`),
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
			extra={verdicts.length > 0 && <Verdicts verdicts={verdicts} />}
		>
			<div
				role="img"
				aria-label={spoken}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className="inline-flex items-center gap-2.5 whitespace-nowrap outline-offset-4 focus-visible:outline-2 focus-visible:outline-action"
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
				{warning &&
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

const Verdicts = ({
	verdicts,
}: {
	verdicts: ReturnType<typeof verdictsOf>;
}) => (
	<span className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-5 gap-y-1">
		{verdicts.map(({ key, name, met, status }) => {
			const Icon = met ? Check : X;
			return (
				<span key={key} className="contents">
					<span>{name}</span>
					<span
						className={cn(
							"flex items-center gap-1 font-semibold",
							met ? "text-good" : "text-bad",
						)}
					>
						<Icon aria-hidden="true" className="size-3.5" strokeWidth={3} />
						{status}
					</span>
				</span>
			);
		})}
	</span>
);
