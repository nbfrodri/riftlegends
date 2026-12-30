import {
	isLanePlates,
	LAST_LANE_PLATES,
	type MatchEvent,
	type Side,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import type { EventPlayer } from "./event-player";
import { eventSecond } from "./fight-phases";
import { PlayIcon } from "./play-icon";
import { clockTime } from "./playback";
import type { TeamNames } from "./scoreboard";
import { TeamLogo } from "./team-logo";

// Plan 45, decision 3 (#1395): a lane contest with no kill, plates or Flash
// has nothing to tell on its own, so the log shows each span's quiet lanes in
// one row, with the plates its lanes lost (#2028). The facts do not change.

/** First minute of each span in which every lane fights once (plan 45, E1). */
const SPAN_LENGTH = 3;
const FIRST_SPAN = 2;

const quietLane = (e: MatchEvent) =>
	e.kind === "lane" &&
	e.kills.length === 0 &&
	!(e.plates && e.plates.blue + e.plates.red > 0) &&
	!(
		e.spent &&
		[...e.spent.blue, ...e.spent.red].some((s) => s.resource === "flash")
	);

const spanOf = (e: MatchEvent) => ((e.minute - FIRST_SPAN) / SPAN_LENGTH) | 0;

const platesOf = (e: MatchEvent) => e.plates?.[e.side] ?? 0;

export type FeedItem<T extends { event: MatchEvent }> =
	/** `plates` are those its side took in that lane over the span, its own too. */
	| { readonly type: "event"; readonly entry: T; readonly plates: number }
	/** The quiet lanes of a span and the plates no lane row of its own tells. */
	| { readonly type: "quiet"; readonly span: number; readonly lanes: T[] };

/** The lane play a side won in a span: where its plates of that lane are told. */
const playKey = (e: MatchEvent) => `${spanOf(e)}-${e.zone}-${e.side}`;

/** The plates each lane play with a row of its own tells: those of its side in that lane over the span (#2028). */
function platesByPlay(events: readonly MatchEvent[]) {
	const told = new Map<string, number>();
	for (const e of events)
		if (e.kind === "lane" && !quietLane(e)) told.set(playKey(e), platesOf(e));
	for (const e of events.filter(isLanePlates)) {
		const plates = told.get(playKey(e));
		if (plates !== undefined) told.set(playKey(e), plates + platesOf(e));
	}
	return told;
}

/**
 * The entries of the log, newest first. Each span's quiet lanes and plates go
 * in one item, where the newest of them is, but for the plates a lane play
 * with a row of its own tells.
 */
export function groupQuietLanes<T extends { event: MatchEvent }>(
	entries: readonly T[],
): FeedItem<T>[] {
	const told = platesByPlay(entries.map(({ event }) => event));
	const items: FeedItem<T>[] = [];
	const spans = new Map<number, T[]>();
	const share = (entry: T) => {
		const span = spanOf(entry.event);
		const lanes = spans.get(span);
		if (lanes) return lanes.push(entry);
		const first = [entry];
		spans.set(span, first);
		return items.push({ type: "quiet", span, lanes: first });
	};
	for (const entry of entries) {
		const { event } = entry;
		const plates = told.get(playKey(event));
		if (quietLane(event)) share(entry);
		else if (!isLanePlates(event))
			items.push({
				type: "event",
				entry,
				plates: (event.kind === "lane" && plates) || platesOf(event),
			});
		else if (plates === undefined) share(entry);
	}
	return items;
}

const SIDES: readonly Side[] = ["blue", "red"];
const LANE_ZONES = ["lane-top", "lane-mid", "lane-bot"] as const;

const ROLES = {
	"lane-top": ["top"],
	"lane-mid": ["mid"],
	"lane-bot": ["bot", "support"],
} as const;

interface Teams {
	names: TeamNames;
	ids: TeamNames;
}

function PlateBadge({
	id,
	name,
	count,
}: {
	id: string;
	name: string;
	count: number;
}) {
	return (
		<span
			aria-hidden="true"
			className="inline-flex shrink-0 items-center gap-0.5 font-bold text-(--side) tabular-nums"
		>
			<TeamLogo id={id} name={name} className="size-4" />
			<PlayIcon kind="plates" className="size-3.5" />
			{count}
		</span>
	);
}

function LanePair({
	zone,
	events,
	roster,
	names,
	ids,
}: Teams & {
	zone: (typeof LANE_ZONES)[number];
	events: MatchEvent[];
	roster: EventPlayer[];
}) {
	const { t, i18n } = useTranslation();
	if (!events.length) return null;
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	// Plates may arrive before the contest or belong to the losing team.
	const winner = events.find((e) => e.kind === "lane")?.side;
	const roles = ROLES[zone];
	const lane = t(`draft.match.zone.${zone}`);
	const sides = SIDES.map((side) => ({
		side,
		members: roles.flatMap((role) =>
			roster.filter((p) => p.side === side && p.role === role),
		),
		count: events.reduce(
			(sum, e) => sum + (e.side === side ? platesOf(e) : 0),
			0,
		),
	}));
	// «T1: Zeus y Doran. Tomó 2 placas»: a tooltip only takes text.
	const detail = sides.flatMap(({ side, members, count }) => [
		`${names[side]}: ${list.format(members.map((p) => p.handle))}`,
		...(count > 0 ? [t("draft.match.plates", { count })] : []),
	]);
	return (
		<Tooltip
			focusable
			heading={
				winner ? t("draft.match.laneWon", { lane, team: names[winner] }) : lane
			}
			content={detail.join(". ")}
		>
			<div
				data-lane={zone}
				className="grid min-w-0 grid-cols-[1fr_auto_1fr] items-center gap-1"
			>
				<span className="col-start-2 row-start-1 flex text-muted">
					<span className="sr-only">{lane}</span>
					{roles.map((role) => (
						<GameRoleIcon
							key={role}
							role={role}
							size={16}
							label={t(`draft.roles.role.${role}`)}
						/>
					))}
				</span>
				{sides.map(({ side, members, count }) => (
					<span
						key={side}
						data-side={side}
						className={`row-start-1 flex min-w-0 items-center gap-1 ${side === "blue" ? "col-start-1 justify-end" : "col-start-3"}`}
					>
						{count > 0 && (
							<span className={side === "red" ? "order-last flex" : "flex"}>
								<PlateBadge id={ids[side]} name={names[side]} count={count} />
							</span>
						)}
						{members.map((player) => (
							<b
								key={player.role}
								className={`min-w-0 truncate ${winner === side ? "text-(--side)" : "text-muted"}`}
							>
								{player.handle}
							</b>
						))}
					</span>
				))}
			</div>
		</Tooltip>
	);
}

/** One row for a span: its quiet lanes, each in its winner's colour, and the plates each team took. */
export function QuietLanesRow({
	lanes: events,
	names,
	ids,
	players,
}: Teams & {
	lanes: readonly MatchEvent[];
	players: ReadonlyMap<string, EventPlayer>;
}) {
	const { t, i18n } = useTranslation();
	const [newest] = events;
	if (!newest) return null;
	const roster = [...players.values()];
	const plates = events.filter(isLanePlates);
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	return (
		<li className="relative grid grid-cols-[auto_minmax(0,1fr)] content-center gap-x-3.5 border-line border-t py-[9px]">
			<time className="font-bold text-[16px] text-muted">
				{clockTime(eventSecond(newest))}
			</time>
			<div>
				<h3 className="my-0.5 font-bold text-[16px]">
					{t(
						plates.length > 0
							? "draft.match.lanesAndPlates"
							: "draft.match.quietLanes",
					)}
				</h3>
			</div>
			<div className="col-span-2 grid min-w-0 grid-cols-1 gap-0.5 text-[12px] leading-4">
				{LANE_ZONES.map((zone) => (
					<LanePair
						key={zone}
						zone={zone}
						events={events.filter((e) => e.zone === zone)}
						roster={roster}
						names={names}
						ids={ids}
					/>
				))}
				{SIDES.map((side) => {
					const taken = plates.filter((e) => e.side === side);
					if (taken.length === 0) return null;
					return (
						<p key={side} className="sr-only">
							{t("draft.match.platesTaken", {
								team: names[side],
								count: taken.reduce((sum, e) => sum + platesOf(e), 0),
								lanes: list.format(
									LANE_ZONES.filter((zone) =>
										taken.some((e) => e.zone === zone),
									).map((zone) => t(`draft.match.zone.${zone}`)),
								),
							})}
						</p>
					);
				})}
			</div>
		</li>
	);
}

/**
 * «Took 2 plates» on a lane or siege row that took some (plan 45, #1395,
 * #1397), and on a tower that fell before 15:00 with more than one (#2028).
 */
export function PlatesNote({
	event,
	count,
	names,
	ids,
}: Teams & {
	event: MatchEvent;
	count: number;
}) {
	const { t } = useTranslation();
	const taken = event.kind === "lane" || event.kind === "siege";
	const fell = event.kind === "tower" && event.minute <= LAST_LANE_PLATES;
	if (!(taken && count > 0) && !(fell && count > 1)) return null;
	const text = t("draft.match.plates", { count });
	return (
		<Tooltip focusable heading={names[event.side]} content={text}>
			<p className="flex w-fit" data-side={event.side}>
				<span className="sr-only">{text}</span>
				<PlateBadge
					id={ids[event.side]}
					name={names[event.side]}
					count={count}
				/>
			</p>
		</Tooltip>
	);
}
