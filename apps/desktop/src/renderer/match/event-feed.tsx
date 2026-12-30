import type { MatchEvent, MatchView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { animate as fade } from "motion/mini";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { TeamCrest } from "../draft/team-crest";
import { BaronWhy } from "./baron-why";
import { CauseTags } from "./cause-tags";
import { eventLines, panelTitle } from "./classes";
import { DeathMarks } from "./death-marks";
import { type DrakesTaken, drakesBefore, NO_DRAKES } from "./drake-causes";
import type { EventPlayer } from "./event-player";
import { EventTitle, namedKind } from "./event-title";
import { FightKills } from "./fight-kills";
import { takenAfter, eventSecond as when } from "./fight-phases";
import { FightStarter } from "./fight-starter";
import { GoldNote } from "./gold-note";
import { wording } from "./kill-line";
import { NumbersNote } from "./numbers-note";
import { PlayIcon } from "./play-icon";
import { isPlayName } from "./play-marks";
import { clockTime } from "./playback";
import { groupQuietLanes, PlatesNote, QuietLanesRow } from "./quiet-lanes";
import { ResourcesNote } from "./resources-note";
import { type DeadRoles, deadRolesAt, NOBODY_DEAD } from "./respawns";
import type { TeamNames } from "./scoreboard";
import { SoulNote } from "./soul-note";
import { StealNote } from "./steal-note";
import { StruggleNote } from "./struggle-note";

/** Causes of no points told in a line of their own: they moved no chance of the event. */
const TOLD = [
	"ace",
	"chase",
	"chaseAgain",
	"baronSiege",
	"openLanes",
	"nexusSiege",
	"baseFight",
	"siegeThrough",
] as const;

const EventRow = memo(function EventRow({
	event,
	drakes,
	dead,
	after,
	plates,
	teams,
	players,
	animate,
}: {
	event: MatchEvent;
	/** The dragons each side had when it began (#911). */
	drakes: DrakesTaken;
	/** Who was dead when it began (#2023). */
	dead: DeadRoles;
	/** What the winner of a fight took after it (#1272). */
	after: readonly MatchEvent[];
	/** The plates its side took with it (#2028). */
	plates: number;
	/** Both teams' names and ids; the event's side is its own. */
	teams: { names: TeamNames; ids: TeamNames };
	players: ReadonlyMap<string, EventPlayer>;
	animate: boolean;
}) {
	const { t } = useTranslation();
	const team = teams.names[event.side];
	const teamId = teams.ids[event.side];
	const row = useRef<HTMLLIElement>(null);
	useEffect(() => {
		if (!animate || !row.current) return;
		const entrance = fade(
			[row.current],
			{ opacity: [0, 1] },
			{ duration: 0.16 },
		);
		return () => entrance.complete();
	}, [animate]);
	const variant = wording(when(event));
	const play = namedKind(event);
	const causes = event.causes
		.filter(({ points }) => points !== 0)
		.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
	return (
		<li
			ref={row}
			data-side={event.side}
			className="relative grid min-h-[clamp(78px,12vh,120px)] grid-cols-[auto_minmax(0,1fr)] content-center gap-3.5 border-line border-t py-[9px]"
		>
			<time className="font-bold text-(--side) text-[16px]">
				{clockTime(when(event))}
			</time>
			<div className={eventLines}>
				<p className="flex items-center gap-1.5 font-bold text-(--side) text-[11px] uppercase tracking-[0.04em]">
					<span role="img" aria-label={team} className="flex">
						<TeamCrest
							id={teamId}
							name={team}
							className="h-[22px] w-[30px] object-contain"
						/>
					</span>
					{t(`draft.match.zone.${event.zone}`)}
				</p>
				<h3 className="flex items-center gap-1.5 font-bold text-[16px]">
					{isObjectiveKind(event.kind) && (
						<MapIcon kind={event.kind} drake={event.drake} />
					)}
					{isPlayName(play) && <PlayIcon kind={play} />}
					<EventTitle event={event} />
				</h3>
				<SoulNote event={event} drakes={drakes} team={team} />
				{event.steal && (
					<StealNote steal={event.steal} players={players} variant={variant} />
				)}
				<FightStarter event={event} names={teams.names} />
				<FightKills event={event} after={after} players={players} />
				<CauseTags
					names={teams.names}
					causes={causes}
					event={event}
					dead={dead}
					drakes={drakes}
				/>
				<NumbersNote
					event={event}
					dead={dead}
					names={teams.names}
					ids={teams.ids}
				/>
				<PlatesNote event={event} count={plates} {...teams} />
				<GoldNote event={event} players={players} />
				<StruggleNote event={event} players={players} />
				<ResourcesNote {...teams} event={event} players={players} />
				<DeathMarks causes={event.causes} />
				<BaronWhy causes={event.causes} />
				{TOLD.filter((mark) =>
					event.causes.some(({ key }) => key === mark),
				).map((mark) => (
					<Tooltip
						key={mark}
						focusable
						content={t(`draft.match.cause.${mark}`)}
					>
						<p className="w-fit text-muted">
							{t(`draft.match.causeTag.${mark}`)}
						</p>
					</Tooltip>
				))}
			</div>
		</li>
	);
});

const NONE: readonly MatchEvent[] = [];

export function EventFeed({
	facts,
	second,
	names,
	ids,
	players,
	ended,
}: {
	facts: MatchView["facts"];
	second: number;
	names: TeamNames;
	ids: TeamNames;
	players: ReadonlyMap<string, EventPlayer>;
	ended: boolean;
}) {
	const { t } = useTranslation();
	const reduceMotion = useReducedMotion();
	const [limit, setLimit] = useState(12);
	const events = useMemo(() => {
		const played = facts.filter((f) => f.type === "match.event");
		const taken = drakesBefore(played);
		return played
			.map((event, index) => ({
				event,
				index,
				at: when(event),
				drakes: taken[index] ?? NO_DRAKES,
				dead: event.down
					? deadRolesAt(facts, when(event), players)
					: NOBODY_DEAD,
			}))
			.sort((a, b) => b.at - a.at || b.index - a.index);
	}, [facts, players]);
	const teams = useMemo(() => ({ names, ids }), [names, ids]);
	const all = useMemo(() => events.map(({ event }) => event), [events]);
	const sideOf = (id: string) => players.get(id)?.side;
	const first = events.findIndex((e) => e.at <= second);
	const items = useMemo(
		() => (first === -1 ? [] : groupQuietLanes(events.slice(first))),
		[events, first],
	);
	const count = items.length;
	return (
		// Size the map row from its tables; earlier events scroll inside this panel.
		<section className="flex min-h-0 min-w-0 flex-col bg-panel p-(--pad) [--pad:clamp(12px,1.3vw,20px)] [contain:size]">
			<h2 className={`${panelTitle} mb-3`}>{t("draft.match.events")}</h2>
			<div className="h-0 min-h-0 flex-1 scroll-edge-(--pad)">
				{count === 0 && (
					<p className="border-line border-t pt-3.5 text-muted">
						{t("draft.match.noEvents")}
					</p>
				)}
				<ol aria-label={t("draft.match.events")} className="flex flex-col">
					{items.slice(0, limit).map((item) => {
						if (item.type === "quiet")
							return (
								<QuietLanesRow
									key={`quiet-${item.span}`}
									lanes={item.lanes.map(({ event }) => event)}
									players={players}
									{...teams}
								/>
							);
						const { event, index, drakes, dead } = item.entry;
						return (
							<EventRow
								key={index}
								event={event}
								drakes={drakes}
								dead={dead}
								plates={item.plates}
								after={
									event.kind === "fight"
										? takenAfter(event, all, sideOf, second)
										: NONE
								}
								players={players}
								teams={teams}
								animate={!ended && !reduceMotion}
							/>
						);
					})}
				</ol>
				{count > limit && (
					<Button
						variant="secondary"
						className="mt-2"
						onClick={() => setLimit((n) => n + 12)}
					>
						{t("draft.match.earlier")}
					</Button>
				)}
			</div>
		</section>
	);
}
