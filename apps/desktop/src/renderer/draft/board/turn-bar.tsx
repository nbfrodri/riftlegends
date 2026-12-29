import type { DraftView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Check, Lightbulb } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { COMPACT, CoachControl } from "../coach-control";
import { RejectedText, RetryButton } from "../retry-turn";
import { teamName, useDraftSession } from "../session";
import { CoachHelp, HELP_PANEL_ID } from "./coach-help";

export type Turn = Extract<
	NonNullable<DraftView["turn"]>,
	{ action: "ban" | "pick" | "roles" }
>;

/** The bans and picks made so far: the step of the turn, as the core counts it. */
export const stepOf = ({ blue, red }: DraftView) =>
	blue.bans.length + blue.picks.length + red.bans.length + red.picks.length;

/** The big text of the bar out of the user's turn. */
const WAITING =
	"truncate font-bold font-display text-[clamp(20px,2vw,30px)] leading-[1.15] tracking-champion";

export const HELP_BUTTON = "[data-help-button]";

/**
 * The big text: the user's selection, whose turn it is or why it stopped. The
 * user's shrinks with the room Confirm leaves it, so it is never cut.
 */
function TurnText(props: {
	team: string;
	mine: boolean;
	selected: { readonly name: string } | null;
}) {
	const { t } = useTranslation();
	const { rejection } = useDraftSession();
	return (
		// The failed save's dialog, or an alert, has already said a refusal.
		<div
			aria-live={rejection ? "off" : "polite"}
			className="@container min-w-0 flex-1"
		>
			{props.mine ? (
				<h2 className="truncate font-bold font-display text-[min(clamp(24px,2.5vw,38px),8cqi)] leading-[1.15] tracking-champion">
					{props.selected?.name ?? t("draft.board.choose")}
				</h2>
			) : rejection ? (
				<RejectedText className={WAITING} />
			) : (
				<p role="status" className={`${WAITING} text-muted`}>
					{t("draft.board.theirTurn", { team: props.team })}
				</p>
			)}
		</div>
	);
}

/**
 * The bar under the grid: whose turn it is, the selection and Confirm, the help
 * of the team's coach (#2140) and who drafts for the user (#1276).
 */
export function TurnBar(props: {
	turn: Turn;
	view: DraftView;
	mine: boolean;
	selected: { readonly id: string; readonly name: string } | null;
	onSelect: (id: string) => void;
	onConfirm: () => Promise<boolean>;
	helpOpen: boolean;
	onHelpOpen: (open: boolean) => void;
	onHandOver: () => void;
}) {
	const { t } = useTranslation();
	const { options, coached, inSeason, rejection } = useDraftSession();
	const { turn, view, mine, selected, helpOpen } = props;
	const [confirmedView, setConfirmedView] = useState<DraftView | null>(null);
	const missing = !!inSeason?.career && view.assistant !== "ready";
	const busy = confirmedView === view;
	const confirm = async () => {
		setConfirmedView(view);
		// Keep this turn disabled until its new view arrives, or allow a retry on rejection.
		if (!(await props.onConfirm())) {
			setConfirmedView((previous) => (previous === view ? null : previous));
		}
	};
	const team = teamName(options, turn.team);
	const side = view[turn.side];
	const label =
		turn.action === "ban"
			? t("draft.board.turn.ban", { n: side.bans.length + 1, team })
			: t("draft.board.turn.pick", {
					slot: `${turn.side === "blue" ? "B" : "R"}${side.picks.length + 1}`,
					team,
				});
	return (
		<div
			data-keep-selection
			data-turn-bar
			className="relative -mx-[15px] mt-auto flex flex-col-reverse border-line border-t bg-surface px-[15px] pt-[4px] pb-[5px]"
		>
			{/* Confirm comes first by keyboard, right after the pool; second on screen. */}
			{/* As tall as Confirm and the selection, also without them: nothing moves between turns. */}
			<div className="flex min-h-[max(37px,calc(clamp(24px,2.5vw,38px)*1.15))] items-center justify-between gap-3.5">
				<TurnText team={team} mine={mine} selected={selected} />
				{rejection && <RetryButton className="py-1" />}
				{!coached && !rejection && (
					<Button
						data-silent-click
						className="py-1"
						disabled={!mine || !selected || busy}
						onClick={() => void confirm()}
					>
						<Check aria-hidden="true" className="size-4" />
						{t(`draft.board.confirm.${turn.action === "ban" ? "ban" : "pick"}`)}
					</Button>
				)}
			</div>
			<div className="mb-px flex items-center justify-between gap-2">
				<p
					aria-live="polite"
					className="min-w-0 truncate font-semibold text-[11px] text-action uppercase tracking-[0.055em]"
				>
					{label}
				</p>
				<div className="flex min-w-0 shrink-0 items-center gap-2">
					{!coached && (
						<Tooltip
							disabled={!missing}
							content={t(
								view.assistant === "searching"
									? "draft.help.searching"
									: "draft.help.missing",
							)}
							focusable
						>
							<Button
								variant="secondary"
								className={COMPACT}
								data-help-button
								aria-expanded={helpOpen}
								aria-controls={helpOpen ? HELP_PANEL_ID : undefined}
								disabled={!mine || busy || missing}
								focusableWhenDisabled={missing}
								onClick={() => props.onHelpOpen(!helpOpen)}
							>
								<Lightbulb aria-hidden="true" className="size-3.5" />
								{t("draft.help.ask")}
							</Button>
						</Tooltip>
					)}
					{helpOpen && (
						<CoachHelp
							step={stepOf(view)}
							selected={selected?.id ?? null}
							onSelect={props.onSelect}
						/>
					)}
					<CoachControl compact disabled={busy} onHandOver={props.onHandOver} />
				</div>
			</div>
		</div>
	);
}
