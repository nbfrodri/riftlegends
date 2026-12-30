import {
	CONTRACT_VERSION,
	type DraftView,
	type MatchView,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Pause, Play, SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { riftElements } from "../../shared/rift-elements";
import { CoreErrorMessage, useCoreQuery } from "../core";
import { PageHeader } from "../draft/page-header";
import {
	championLabel,
	playerProfile,
	teamName,
	useDraftSession,
} from "../draft/session";
import { panel as panelBox, sideColors } from "./classes";
import { EventFeed } from "./event-feed";
import { FaceToFace } from "./face-to-face";
import { GoldChart } from "./gold-chart";
import { MatchLoading } from "./match-loading";
import { drakesAhead, pitsAt } from "./pit-timers";
import { markSeconds, playsAt } from "./play-marks";
import { clockTime, usePlayback } from "./playback";
import { respawnCountdowns, respawnFractions } from "./respawns";
import { RiftMap } from "./rift-map";
import { TeamTotals } from "./scoreboard";
import { speedOptions } from "./speed-options";
import { spellTimers, ultTimers } from "./spell-timers";
import { stealAt } from "./steals";
import { teamMap } from "./team-map";
import { TeamPanel } from "./team-panel";

const eventRoles = ["top", "jungle", "mid", "bot", "support"] as const;

function Replay({ match, entry }: { match: MatchView; entry: DraftView }) {
	const { options, present, rules, speed, setSpeed, inSeason } =
		useDraftSession();
	const progress = inSeason?.progress;
	const { t } = useTranslation();
	const start = match.facts[0];
	const last = match.facts.at(-1);
	const end = last?.type === "match.ended" ? last : undefined;
	const lineup = useMemo(
		() =>
			new Map(
				end?.players.map(({ player, champion }) => [
					player,
					{
						handle: playerProfile(options, player)?.handle ?? player,
						champion,
						championName: championLabel(options, champion),
					},
				]),
			),
		[end, options],
	);
	// Only the final score exists: the face to face shows it once the game is over.
	const vision = useMemo(
		() => new Map(end?.players.map((p) => [p.player, p.vision])),
		[end],
	);
	const eventPlayers = useMemo(
		() =>
			new Map(
				[...lineup].flatMap(([id, entry]) => {
					const index = match.snapshots
						.find((snap) => snap.players.length > 0)
						?.players.findIndex((p) => p.player === id);
					const role = eventRoles[(index ?? -1) % eventRoles.length];
					// Snapshot players are blue then red, each in role order.
					const side = (index ?? 0) < eventRoles.length ? "blue" : "red";
					return index !== undefined && index >= 0 && role
						? [[id, { ...entry, role, side }] as const]
						: [];
				}),
			),
		[lineup, match.snapshots],
	);
	const player = usePlayback(
		end?.duration ?? 0,
		speed,
		setSpeed,
		progress?.clock,
	);
	const onEnded = progress?.onEnded;
	useEffect(() => {
		if (player.ended) onEnded?.(match.game);
	}, [player.ended, onEnded, match.game]);
	const [panel, setPanel] = useState<"map" | "faceToFace">("map");
	const index = player.ended
		? match.snapshots.length - 1
		: Math.floor(player.second / 60);
	const snapshot = match.snapshots[index];
	const pits = pitsAt(match, index, player.second);
	const drakes = drakesAhead(match.facts, player.second);
	if (start?.type !== "match.started" || !end || !snapshot) return null;
	const names = {
		blue: teamName(options, start.blue),
		red: teamName(options, start.red),
	};
	// The loser's nexus falls with the last event, and the game is over.
	const result = (team: string) =>
		player.ended ? (end.winner === team ? "won" : "lost") : undefined;
	const views = {
		blue: teamMap(snapshot.blue, player.second, result(start.blue)),
		red: teamMap(snapshot.red, player.second, result(start.red)),
	};
	// On reopening a played game the series score already includes this win.
	// `wins` follows the series' teams, which need not put the user's first.
	const won = (index: 0 | 1) =>
		entry.phase !== "result" && rules?.teams[index] === end.winner ? 1 : 0;
	const wins: [number, number] = [
		entry.wins[0] - won(0),
		entry.wins[1] - won(1),
	];
	const score = {
		game: match.game,
		wins,
		blue: { team: start.blue },
		red: { team: start.red },
	};
	return (
		<>
			<PageHeader stage="match" score={score}>
				<div className="text-right">
					<p className="text-xs font-bold uppercase tracking-wider text-muted">
						{t("draft.match.clock")}
					</p>
					<time
						role="timer"
						aria-label={t("draft.match.clock")}
						className="text-[32px] font-bold leading-none tabular-nums"
					>
						{clockTime(player.second)}
					</time>
				</div>
			</PageHeader>
			<div
				className={`grid flex-1 grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] max-[1400px]:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)] grid-rows-[clamp(78px,11.5vh,100px)_clamp(36px,8vh,80px)_1fr] gap-3 text-[14px] short:gap-y-2 leading-[1.3] tabular-nums ${sideColors}`}
			>
				<TeamTotals snapshot={snapshot} names={names} ids={start} />
				{/* The chart takes a row from the event feed, so leads read at a glance. */}
				<div className="row-span-2 min-h-0">
					<GoldChart
						snapshots={match.snapshots}
						index={index}
						names={names}
						duration={end.duration}
					/>
				</div>
				<div className="row-span-2 grid min-h-0">
					{/* Both panes share one cell and stay in the layout, so switching
					    panels never changes the row height. */}
					<section
						aria-label={t("draft.match.panelMap")}
						className={`${panelBox} grid min-h-0 min-w-0 grid-cols-[minmax(9.5rem,1fr)_minmax(0,4fr)_minmax(9.5rem,1fr)] grid-rows-[auto_auto_minmax(0,1fr)] gap-x-[clamp(10px,1.2vw,24px)] gap-y-[clamp(6px,1.4vh,16px)] [grid-area:1/1] ${panel === "map" ? "" : "invisible"}`}
						inert={panel !== "map"}
					>
						<TeamPanel
							side="blue"
							id={start.blue}
							name={names.blue}
							view={views.blue}
						/>
						{/* The panels share the rows (#1275); the map spans them all. */}
						<div className="row-span-3 grid min-h-0 min-w-0">
							<RiftMap
								names={names}
								ids={start}
								views={views}
								pits={pits}
								drakes={drakes}
								// Chemtech has no rift of its own: it keeps the base one.
								rift={riftElements.find((element) => element === drakes.map)}
								second={player.second}
								minute={snapshot.minute}
								stolen={stealAt(match.facts, player.second)}
								plays={playsAt(match.facts, player.second, {
									sideOf: (id) => eventPlayers.get(id)?.side,
									seconds: markSeconds(player.speed),
								})}
								players={eventPlayers}
								facts={match.facts}
							/>
						</div>
						<TeamPanel
							side="red"
							id={start.red}
							name={names.red}
							view={views.red}
						/>
					</section>
					<div
						className={`min-w-0 [grid-area:1/1] ${panel === "faceToFace" ? "" : "invisible"}`}
						inert={panel !== "faceToFace"}
					>
						<FaceToFace
							snapshot={snapshot}
							names={names}
							lineup={lineup}
							vision={player.ended ? vision : undefined}
							down={respawnCountdowns(match.facts, player.second)}
							downFraction={respawnFractions(match.facts, player.second)}
							spells={spellTimers(snapshot, match.facts, player.second)}
							ults={ultTimers(
								snapshot,
								match.facts,
								player.second,
								match.snapshots[index + 1],
							)}
						/>
					</div>
				</div>
				<EventFeed
					players={eventPlayers}
					ids={start}
					facts={match.facts}
					second={player.second}
					names={names}
					ended={player.ended}
				/>
			</div>
			<footer className="flex items-center gap-3 border-t border-line pt-3 short:pt-2">
				<span className="text-muted">{t("draft.match.panel")}</span>
				<SegmentedControl
					label={t("draft.match.panel")}
					options={[
						{ value: "map", label: t("draft.match.panelMap") },
						{ value: "faceToFace", label: t("draft.match.faceToFace") },
					]}
					value={panel}
					onChange={setPanel}
				/>
				<span aria-hidden="true" className="h-5 border-l border-line" />
				{!player.ended && (
					<>
						<Button
							variant="ghost"
							className="border border-line"
							onClick={() => player.pause(!player.paused)}
						>
							{player.paused ? <Play size={16} /> : <Pause size={16} />}
							{t(player.paused ? "draft.match.resume" : "draft.match.pause")}
						</Button>
						<span className="text-muted">{t("draft.match.speed")}</span>
						<SegmentedControl
							label={t("draft.match.speed")}
							options={speedOptions(t)}
							value={player.speed}
							onChange={player.setSpeed}
						/>
					</>
				)}
				{player.ended ? (
					<Button className="ml-auto" onClick={() => present("result")}>
						{t("draft.match.result")}
					</Button>
				) : (
					<Button className="ml-auto" onClick={player.skip}>
						{t("draft.match.skip")}
						<SkipForward size={17} />
					</Button>
				)}
			</footer>
		</>
	);
}

function RecordedGame({ entry, ready }: { entry: DraftView; ready: boolean }) {
	const { sessionId } = useDraftSession();
	const game = entry.phase === "side" ? entry.game - 1 : entry.game;
	const query = useCoreQuery(
		{ v: CONTRACT_VERSION, kind: "match.view", sessionId, params: { game } },
		{ affectedBy: () => false, enabled: ready },
	);
	if (ready && query.error) return <CoreErrorMessage error={query.error} />;
	return ready && query.data ? (
		<Replay match={query.data} entry={entry} />
	) : (
		<MatchLoading entry={entry} game={game} />
	);
}

export function MatchScreen() {
	const { view, present, send, strategy } = useDraftSession();
	// Keep the pre-game score and game number when match.play advances the core.
	const [entry] = useState(view);
	const [ready, setReady] = useState(entry?.phase !== "result");
	const [failed, setFailed] = useState(false);
	const started = useRef(false);
	const { t } = useTranslation();
	useEffect(() => {
		if (!entry || ready || failed || started.current) return;
		started.current = true;
		present("match");
		void send("match.play", strategy ? { strategy } : {}).then((ok) => {
			if (ok) setReady(true);
			else {
				started.current = false;
				setFailed(true);
			}
		});
	}, [entry, ready, failed, present, send, strategy]);
	if (!entry) return null;
	if (failed)
		return (
			<Button onClick={() => setFailed(false)}>{t("draft.match.retry")}</Button>
		);
	return <RecordedGame entry={entry} ready={ready} />;
}
