import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { eventSecond } from "./fight-phases";
import { clockTime } from "./playback";

// Plan 45, decision 3 (#1395): a lane contest with no kill, plates or Flash
// has nothing to tell on its own, so the log shows each span's quiet lanes in
// one row. The facts do not change.

/** First minute of each span in which every lane fights once (plan 45, E1). */
const SPAN_LENGTH = 3;
const FIRST_SPAN = 2;

export const quietLane = (e: MatchEvent) =>
	e.kind === "lane" &&
	e.kills.length === 0 &&
	!(e.plates && e.plates.blue + e.plates.red > 0) &&
	!(
		e.spent &&
		[...e.spent.blue, ...e.spent.red].some((s) => s.resource === "flash")
	);

const spanOf = (e: MatchEvent) => ((e.minute - FIRST_SPAN) / SPAN_LENGTH) | 0;

export type FeedItem<T extends { event: MatchEvent }> =
	| { readonly type: "event"; readonly entry: T }
	| { readonly type: "quiet"; readonly span: number; readonly lanes: T[] };

/**
 * The entries of the log, newest first, with each span's quiet lanes in one
 * item where the newest of them is.
 */
export function groupQuietLanes<T extends { event: MatchEvent }>(
	entries: readonly T[],
): FeedItem<T>[] {
	const items: FeedItem<T>[] = [];
	const spans = new Map<number, T[]>();
	for (const entry of entries) {
		if (!quietLane(entry.event)) {
			items.push({ type: "event", entry });
			continue;
		}
		const span = spanOf(entry.event);
		const lanes = spans.get(span);
		if (lanes) lanes.push(entry);
		else {
			const first = [entry];
			spans.set(span, first);
			items.push({ type: "quiet", span, lanes: first });
		}
	}
	return items;
}

const LANE_NAMES: Partial<Record<MatchEvent["zone"], string>> = {
	"lane-top": "Top",
	"lane-mid": "Mid",
	"lane-bot": "Bot",
};

/** One row for a span's quiet lanes: each lane in its winner's colour. */
export function QuietLanesRow({ lanes }: { lanes: readonly MatchEvent[] }) {
	const { t } = useTranslation();
	const [newest] = lanes;
	if (!newest) return null;
	const oldestFirst = [...lanes].reverse();
	return (
		<li className="relative grid grid-cols-[auto_minmax(0,1fr)] content-center gap-3.5 border-line border-t py-[9px]">
			<time className="font-bold text-[16px] text-muted">
				{clockTime(eventSecond(newest))}
			</time>
			<div>
				<h3 className="my-0.5 font-bold text-[16px]">
					{t("draft.match.quietLanes")}
				</h3>
				<p className="flex gap-3 font-bold text-[12px]">
					{oldestFirst.map((lane) => (
						<span
							key={`${lane.minute}-${lane.zone}`}
							data-side={lane.side}
							className="text-(--side)"
						>
							{LANE_NAMES[lane.zone]}
						</span>
					))}
				</p>
			</div>
		</li>
	);
}

/** «Took 2 plates» on a lane row that took some (plan 45, #1395). */
export function PlatesNote({ event }: { event: MatchEvent }) {
	const { t } = useTranslation();
	const count = event.plates?.[event.side] ?? 0;
	if (event.kind !== "lane" || count === 0) return null;
	return <p className="text-muted">{t("draft.match.plates", { count })}</p>;
}
