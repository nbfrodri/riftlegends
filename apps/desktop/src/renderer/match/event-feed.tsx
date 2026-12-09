import type { MatchEvent, MatchView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { animate as fade } from "motion/mini";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FeedIcon } from "../assets/feed-icon";
import { GameRoleIcon } from "../assets/game-role-icon";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { ChampionPortrait } from "../draft/champion-portrait";
import { TeamCrest } from "../draft/team-crest";
import { CauseTags } from "./cause-tags";
import { feedLine, panelTitle } from "./classes";
import { type EventPlayer, Participant } from "./event-player";
import { NumbersNote } from "./numbers-note";
import { clockTime } from "./playback";
import { ResourcesNote } from "./resources-note";
import type { TeamNames } from "./scoreboard";
import { StealNote } from "./steal-note";
import { StruggleNote } from "./struggle-note";

/** Role icon and portrait only: the name is read aloud and shown in the tooltip. */
function Assister({
	player,
	id,
}: {
	player: EventPlayer | undefined;
	id: string;
}) {
	const { t } = useTranslation();
	if (!player) return <b data-assister>{id}</b>;
	return (
		<Tooltip content={player.handle}>
			<span
				data-assister
				className="relative inline-flex shrink-0 items-center gap-1"
			>
				<GameRoleIcon
					role={player.role}
					size={20}
					label={t(`draft.roles.role.${player.role}`)}
				/>
				<ChampionPortrait
					id={player.champion}
					label={player.championName}
					size="line"
				/>
				<b className="sr-only">{player.handle}</b>
			</span>
		</Tooltip>
	);
}

const when = (e: MatchEvent) => (e.minute - 1) * 60 + e.second;
const wording = (second: number) => (second % 2 === 0 ? 0 : 1);

function PlayLabels({
	kill,
	variant,
}: {
	kill: MatchEvent["kills"][number];
	variant: 0 | 1;
}) {
	const { t } = useTranslation();
	return (
		<>
			{kill.firstBlood && <strong>{t("draft.match.play.firstBlood")}</strong>}
			{kill.soloKill && (
				<strong>{t(`draft.match.play.soloKill.${variant}`)}</strong>
			)}
			{kill.spree && (
				<strong>{t(`draft.match.play.spree.${kill.spree}`)}</strong>
			)}
			{kill.shutdown && (
				<strong data-shutdown className="inline-flex items-center gap-1">
					<FeedIcon kind="gold" />
					{t(`draft.match.play.shutdown.${variant}`, { gold: kill.shutdown })}
				</strong>
			)}
			{kill.ace && <strong>{t("draft.match.play.ace")}</strong>}
		</>
	);
}

const EventRow = memo(function EventRow({
	event,
	team,
	teamId,
	players,
	animate,
}: {
	event: MatchEvent;
	team: string;
	teamId: string;
	players: ReadonlyMap<string, EventPlayer>;
	animate: boolean;
}) {
	const { t } = useTranslation();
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
			<div>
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
				<h3 className="my-0.5 flex items-center gap-1.5 font-bold text-[16px]">
					{isObjectiveKind(event.kind) && <MapIcon kind={event.kind} />}
					{t(`draft.match.kind.${event.kind}`)}
				</h3>
				{event.steal && (
					<StealNote steal={event.steal} players={players} variant={variant} />
				)}
				{event.kills.map((kill, index) => {
					const { killer, victim, assists, multikill } = kill;
					return (
						<div
							// biome-ignore lint/suspicious/noArrayIndexKey: kills retain the order recorded in the event.
							key={index}
							data-kill
						>
							<p
								className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 ${feedLine}`}
							>
								<Participant player={players.get(killer)} id={killer} />
								<FeedIcon kind="kill" />
								<span className="sr-only">{t("draft.match.killVerb")}</span>
								<Participant player={players.get(victim)} id={victim} />
								{multikill && (
									<strong
										data-multikill
										className="inline-flex items-center gap-1 text-action"
									>
										<FeedIcon kind="kill" />
										{t(`draft.match.multikill.${multikill}`)}
									</strong>
								)}
								<PlayLabels
									kill={kill}
									variant={wording(variant + (kill.fightSecond ?? 0))}
								/>
							</p>
							{assists.length > 0 && (
								<p
									data-assists
									className={`flex flex-nowrap items-center gap-x-1.5 ${feedLine}`}
								>
									<span className="shrink-0 text-muted">
										{t("draft.match.assistedBy")}
									</span>
									{assists.map((player) => (
										<Assister
											key={player}
											player={players.get(player)}
											id={player}
										/>
									))}
								</p>
							)}
						</div>
					);
				})}
				<CauseTags causes={causes} event={event} />
				<NumbersNote event={event} />
				<StruggleNote event={event} players={players} />
				<ResourcesNote event={event} players={players} />
				{event.causes.some(({ key }) => key === "ace") && (
					<p className="text-muted">{t("draft.match.cause.ace")}</p>
				)}
			</div>
		</li>
	);
});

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
	const events = useMemo(
		() =>
			facts
				.filter((f) => f.type === "match.event")
				.map((event, index) => ({ event, index, at: when(event) }))
				.sort((a, b) => b.at - a.at || b.index - a.index),
		[facts],
	);
	const first = events.findIndex((e) => e.at <= second);
	const count = first === -1 ? 0 : events.length - first;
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
					{count > 0 &&
						events
							.slice(first, first + limit)
							.map(({ event, index }) => (
								<EventRow
									key={index}
									event={event}
									players={players}
									team={names[event.side]}
									teamId={ids[event.side]}
									animate={!ended && !reduceMotion}
								/>
							))}
				</ol>
				{count > limit && (
					<Button variant="ghost" onClick={() => setLimit((n) => n + 12)}>
						{t("draft.match.earlier")}
					</Button>
				)}
			</div>
		</section>
	);
}
