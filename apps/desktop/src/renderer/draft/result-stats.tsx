import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { useTranslation } from "react-i18next";
import { ResultCrest } from "./result-crest";
import { DamageBars } from "./result-damage";
import { clock, type GameResult } from "./result-data";
import { TeamSummary } from "./result-summary";
import { StatsTable } from "./result-table";
import { teamName, useSeriesOptions } from "./session";

/**
 * The map's numbers (#1080), as the broadcasts show them after a game: the
 * team summary and the damage to champions. «Todas las estadísticas» opens the
 * full table (#1079) in a dialog.
 */
export function Stats({
	game,
	showWinner,
	sides,
}: {
	game: GameResult;
	showWinner: boolean;
	sides: readonly ["blue" | "red", "blue" | "red"];
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const victory = t("draft.result.victory", {
		team: teamName(options, game.winner),
	});
	return (
		<section className="flex min-h-0 flex-col bg-panel px-3 py-3 text-[clamp(13px,0.85vw,18px)] short:py-2">
			<div className="flex flex-wrap items-center justify-between gap-x-4">
				<p className="font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
					{t("draft.result.game.label", {
						game: game.game,
						duration: clock(game.duration),
						blue: game.kills.blue,
						red: game.kills.red,
					})}
				</p>
				<div className="flex items-center gap-3">
					{showWinner && (
						<h2
							aria-label={victory}
							className={
								game.winner === game.blue ? "text-side-blue" : "text-side-red"
							}
						>
							<span className="flex items-center gap-2 font-bold font-display text-[1.25em] leading-none">
								<ResultCrest team={game.winner} className="h-6 w-9" />
								{victory}
							</span>
						</h2>
					)}
					<AlertDialog>
						<AlertDialogTrigger
							variant="secondary"
							className="min-h-0 px-3 py-1"
						>
							{t("draft.result.stats.open")}
						</AlertDialogTrigger>
						<AlertDialogContent
							title={t("draft.result.stats.open")}
							description={t("draft.result.stats.description", {
								game: game.game,
								duration: clock(game.duration),
							})}
							body={
								<div className="mt-3 max-h-[60vh] overflow-y-auto">
									<StatsTable game={game} sides={sides} />
								</div>
							}
							className="w-[min(clamp(820px,64vw,1240px),calc(100vw-32px))]"
						>
							<AlertDialogCancel>
								{t("draft.result.stats.close")}
							</AlertDialogCancel>
						</AlertDialogContent>
					</AlertDialog>
				</div>
			</div>
			<TeamSummary game={game} sides={sides} />
			<DamageBars game={game} sides={sides} />
		</section>
	);
}
