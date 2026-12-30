import type { CareerOverview } from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { ChangeArrow } from "@rift-legends/ui-kit/components/change-arrow";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import type { SeasonHandle } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { type Level, levelColor, levelFill } from "../level-scale";
import { big, figure, small } from "./home/section";
import { Meter } from "./meter";
import { useSeasonCommand } from "./season-command";

// The board's trust on Inicio (plan 14 §6, T4): its value, and how each
// season that counts moved it. A career saved before the option shows in its
// place the control that turns it on, once (D11 and I6).

type Board = NonNullable<CareerOverview["board"]>;

const FULL = 10_000;
export const percent = (value: number) => Math.round(value / 100);

/** Low from half down: one more season of more than half missed takes it all. */
export const trustLevel = (trust: number): Level =>
	trust >= 8_000 ? "high" : trust > FULL / 2 ? "mid" : "low";

/** The seasons that count, each with what it really moved: trust has a top. */
const movesOf = ({ steps }: Board) =>
	steps.map(({ season, objectives, trust }, index) => ({
		season,
		met: objectives.filter(({ met }) => met).length,
		total: objectives.length,
		moved: percent(trust) - percent(steps[index - 1]?.trust ?? FULL),
	}));

export function Trust({ board }: { board: Board }) {
	const { t } = useTranslation();
	const level = trustLevel(board.trust);
	const label = t("career.trust.title");
	const value = t("career.trust.percent", { percent: percent(board.trust) });
	const moves = movesOf(board);
	return (
		<section aria-label={label} className="grid content-start gap-2">
			<p className="flex items-baseline justify-between gap-2 leading-none">
				<span className={small}>{t(`career.trust.level.${level}`)}</span>
				<b className={cn(big, figure, levelColor[level])}>{value}</b>
			</p>
			<div className="flex">
				<Meter
					label={label}
					value={board.trust}
					text={`${t(`career.trust.level.${level}`)}, ${value}`}
					fill={levelFill[level]}
				/>
			</div>
			<ul className={cn(small, "grid gap-0.5 leading-snug")}>
				{moves.map((move) => (
					<Move key={move.season} {...move} />
				))}
				{board.protected ? (
					<li className="text-muted">{t("career.trust.protected")}</li>
				) : (
					!moves.length && (
						<li className="text-muted">{t("career.trust.none")}</li>
					)
				)}
			</ul>
		</section>
	);
}

/** A season that counts: its objectives and the trust they gave or took. */
function Move({
	season,
	met,
	total,
	moved,
}: ReturnType<typeof movesOf>[number]) {
	const { t } = useTranslation();
	return (
		<li className="flex justify-between gap-2">
			<span>
				{total
					? t("career.trust.season", { season, met, count: total })
					: t("career.trust.inherited", { season })}
			</span>
			<TrustMove moved={moved} />
		</li>
	);
}

/** What the trust won or lost, in points. */
export function TrustMove({ moved }: { moved: number }) {
	const { t } = useTranslation();
	return moved === 0 ? (
		<span className="shrink-0 text-muted">{t("career.trust.same")}</span>
	) : (
		<ChangeArrow
			delta={moved}
			label={t(moved > 0 ? "career.trust.up" : "career.trust.down", {
				count: Math.abs(moved),
			})}
		/>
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
		<section
			aria-label={t("newCareer.sacking")}
			className={cn("grid content-start justify-items-start gap-2", small)}
		>
			<p className="leading-snug">{t("newCareer.sackingNote")}</p>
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
			{error && <CoreErrorMessage error={error} />}
		</section>
	);
}
