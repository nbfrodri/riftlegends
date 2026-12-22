import type { CareerOverview } from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import type { SeasonHandle } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { type Level, levelColor, levelFill } from "../level-scale";
import { Meter } from "./meter";
import { box, Panel } from "./panel";
import { useSeasonCommand } from "./season-command";

// The board's trust on Inicio (plan 14 §6, T4): its value, and how each
// season that counts moved it. A career saved before the option shows in its
// place the control that turns it on, once (D11 and I6).

type Board = NonNullable<CareerOverview["board"]>;

const FULL = 10_000;
const percent = (value: number) => Math.round(value / 100);

/** Low from half down: one more season of more than half missed takes it all. */
const trustLevel = (trust: number): Level =>
	trust >= 8_000 ? "high" : trust > FULL / 2 ? "mid" : "low";

/** The seasons that count, each with what it really moved: trust has a top. */
const movesOf = ({ steps }: Board) =>
	steps.map(({ season, objectives, trust }, index) => ({
		season,
		met: objectives.filter(({ met }) => met).length,
		total: objectives.length,
		moved: percent(trust) - percent(steps[index - 1]?.trust ?? FULL),
	}));

export function TrustPanel({ board }: { board: Board }) {
	const { t } = useTranslation();
	const level = trustLevel(board.trust);
	const label = t("career.trust.title");
	const text = t("career.trust.value", {
		level: t(`career.trust.level.${level}`),
		percent: percent(board.trust),
	});
	const moves = movesOf(board);
	return (
		<Panel title={label}>
			<div className={cn(box, "grid gap-2")}>
				<div className="flex items-center gap-3">
					<b
						className={cn(
							"font-bold font-display text-[clamp(16px,1.4vw,22px)] leading-none tracking-[-0.03em]",
							levelColor[level],
						)}
					>
						{text}
					</b>
					<Meter
						label={label}
						value={board.trust}
						text={text}
						fill={levelFill[level]}
					/>
				</div>
				<ul className="grid gap-0.5 text-[13px] leading-snug">
					{moves.map(({ season, met, total, moved }) => (
						<li key={season} className="flex justify-between gap-3">
							<span>
								{total
									? t("career.trust.season", { season, met, count: total })
									: t("career.trust.inherited", { season })}
							</span>
							<span
								className={cn(
									"shrink-0 font-semibold",
									moved > 0 && "text-good",
									moved < 0 && "text-bad",
									moved === 0 && "text-muted",
								)}
							>
								{moved === 0
									? t("career.trust.same")
									: t(moved > 0 ? "career.trust.up" : "career.trust.down", {
											count: Math.abs(moved),
										})}
							</span>
						</li>
					))}
					{board.protected ? (
						<li className="text-muted">{t("career.trust.protected")}</li>
					) : (
						!moves.length && (
							<li className="text-muted">{t("career.trust.none")}</li>
						)
					)}
				</ul>
			</div>
		</Panel>
	);
}

/** Turns the sacking on in a career from before the option; it cannot be undone. */
export function EnableSacking({
	season,
	busy,
}: {
	season: SeasonHandle;
	/** The career is playing: its commands go first. */
	busy: boolean;
}) {
	const { t } = useTranslation();
	const { send, sending, error } = useSeasonCommand(season);
	return (
		<Panel title={t("newCareer.sacking")}>
			<div className={cn(box, "grid gap-2.5")}>
				<div className="flex items-center justify-between gap-4">
					<p className="text-[14px]">{t("newCareer.sackingNote")}</p>
					<AlertDialog>
						<AlertDialogTrigger disabled={busy || sending}>
							{t("career.enableSacking.open")}
						</AlertDialogTrigger>
						<AlertDialogContent
							title={t("career.enableSacking.title")}
							description={t("career.enableSacking.description")}
						>
							<AlertDialogCancel>
								{t("career.enableSacking.cancel")}
							</AlertDialogCancel>
							<AlertDialogAction
								onClick={() =>
									void send({ kind: "career.enableSacking", payload: {} })
								}
							>
								{t("career.enableSacking.confirm")}
							</AlertDialogAction>
						</AlertDialogContent>
					</AlertDialog>
				</div>
				{error && <CoreErrorMessage error={error} />}
			</div>
		</Panel>
	);
}
