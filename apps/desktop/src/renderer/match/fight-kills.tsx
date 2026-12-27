import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { eventLines, feedLine } from "./classes";
import type { EventPlayer } from "./event-player";
import { EventTitle } from "./event-title";
import { eventSecond, fightPhases, killSecond } from "./fight-phases";
import { KillLine } from "./kill-line";
import { clockTime } from "./playback";

const phaseTitle =
	"font-bold text-[11px] text-muted uppercase tracking-[0.04em]";

/**
 * The kills of an event, top to bottom by second (#1272). A fight with more
 * than one phase is split under headings: opening, exchange, clean-up and
 * what the winner took after it (`after`).
 */
export function FightKills({
	event,
	after,
	players,
}: {
	event: MatchEvent;
	after: readonly MatchEvent[];
	players: ReadonlyMap<string, EventPlayer>;
}) {
	const { t } = useTranslation();
	const sideOf = (id: string) => players.get(id)?.side;
	const phases = fightPhases(event, sideOf);
	const line = (kill: MatchEvent["kills"][number], index: number) => (
		<KillLine
			// biome-ignore lint/suspicious/noArrayIndexKey: kills keep their time order.
			key={index}
			kill={kill}
			at={killSecond(event, kill)}
			players={players}
		/>
	);
	if (phases.length + (after.length > 0 ? 1 : 0) < 2)
		return <>{phases.flatMap(({ kills }) => kills).map(line)}</>;
	return (
		<>
			{phases.map(({ phase, kills }) => (
				<section className={eventLines} key={phase} data-phase={phase}>
					<h4 className={phaseTitle}>{t(`draft.match.phase.${phase}`)}</h4>
					{kills.map(line)}
				</section>
			))}
			{after.length > 0 && (
				<section className={eventLines} data-phase="after">
					<h4 className={phaseTitle}>{t("draft.match.phase.after")}</h4>
					<ul className={eventLines}>
						{after.map((taken) => (
							<li
								key={`${eventSecond(taken)}-${taken.kind}`}
								className={`flex items-center gap-x-1.5 ${feedLine}`}
							>
								<time className="text-muted tabular-nums">
									{clockTime(eventSecond(taken))}
								</time>
								{isObjectiveKind(taken.kind) && (
									<MapIcon
										kind={taken.kind}
										drake={taken.drake}
										size="size-5"
									/>
								)}
								<EventTitle event={taken} />
							</li>
						))}
					</ul>
				</section>
			)}
		</>
	);
}
