import type { ScheduleView, SeriesSummary } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { ResultCrest } from "../draft/result-crest";
import { Victory } from "../draft/result-game";
import { Mvp } from "../draft/result-series";
import { teamName, useSeriesOptions } from "../draft/session";
import { inSeriesOrder, scoreText } from "../series-order";

/** What the header and the record of a series tell of it. */
export type PlayedSlot = Pick<
	ScheduleView[number],
	"competition" | "stage" | "day" | "teams" | "score" | "winner"
>;

/**
 * A played series whose maps cannot be replayed (#1302): an AI series played
 * with another version of the simulation or the content (plan 13, D4). Its
 * record still keeps the score, the winner and the MVP.
 */
export function SeriesRecord({
	slot,
	summary,
	mine,
}: {
	slot: PlayedSlot;
	summary: SeriesSummary;
	/** The user's team, on the left (#1499). */
	mine: string | undefined;
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const { winner } = slot;
	const reason = <p className="text-muted">{t("errors.replay-unavailable")}</p>;
	if (!slot.score) return reason;
	const [a, b] = inSeriesOrder(slot.teams, slot.teams, mine);
	const score = inSeriesOrder(slot.score, slot.teams, mine);
	if (!a || !b || !winner) return reason;
	// Without its maps there are no sides: the first team on the left, in blue.
	const sideOf = (team: string) => (team === a ? "blue" : "red");
	return (
		<>
			{reason}
			<Victory
				label={t("draft.result.series.winner")}
				title={t("draft.result.victory", { team: teamName(options, winner) })}
				side={sideOf(winner)}
				crest={<ResultCrest team={winner} className="h-12 w-16" />}
			>
				<span
					role="img"
					aria-label={t("draft.result.series.score", {
						left: teamName(options, a),
						leftWins: score[0],
						right: teamName(options, b),
						rightWins: score[1],
					})}
					className="inline-flex items-center gap-3.5"
				>
					<ResultCrest team={a} className="h-8 w-10" />
					<strong className="whitespace-nowrap font-display text-[28px] tabular-nums">
						{scoreText(score[0], score[1])}
					</strong>
					<ResultCrest team={b} className="h-8 w-10" />
				</span>
			</Victory>
			{summary.mvp && (
				<Mvp mvp={summary.mvp} games={[]} side={sideOf(summary.mvp.team)} />
			)}
		</>
	);
}
