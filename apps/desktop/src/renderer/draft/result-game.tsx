import type { SeriesSummary } from "@rift-legends/contracts";
import { Trans, useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { GoldChart } from "../match/gold-chart";
import { StealTag } from "../match/steal-note";
import {
	eventClock,
	type GameResult,
	gapsOfGame,
	sidesOf,
} from "./result-data";
import { GapsTable } from "./result-gaps";
import { Stats } from "./result-stats";
import { useWhyVariant, VariantA, VariantB, VariantC } from "./result-variants";
import { playerProfile, teamName, useSeriesOptions } from "./session";

/** Winner banner shared by map and series results. */
export function Victory(props: {
	label: string;
	showLabel?: boolean;
	title: string;
	side: "blue" | "red";
	/** Decorative logo alongside the title. */
	crest?: React.ReactNode;
	/** The winner's named logo in place of the title text. */
	titleCrest?: React.ReactNode;
	children?: React.ReactNode;
}) {
	return (
		<section
			aria-label={props.label}
			className="flex items-center justify-between gap-4 bg-panel px-6 py-2 short:py-1"
		>
			<div className="flex items-center gap-4">
				{props.crest}
				<div>
					{props.showLabel && (
						<p className="mb-1 font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
							{props.label}
						</p>
					)}
					<h2
						aria-label={props.title}
						className={`font-bold font-display text-[32px] leading-none tracking-heading short:text-[28px] ${props.side === "blue" ? "text-side-blue" : "text-side-red"}`}
					>
						{props.titleCrest ?? props.title}
					</h2>
				</div>
			</div>
			{props.children}
		</section>
	);
}

type Event = GameResult["disputes"][number];
const STEAL_KINDS = ["dragon", "herald", "baron"] as const;
const isStealKind = (kind: string): kind is (typeof STEAL_KINDS)[number] =>
	(STEAL_KINDS as readonly string[]).includes(kind);

/** A steal as the result tells it: its tag, who stole what and from whom (#1015). */
function StealLine({ event, game }: { event: Event; game: GameResult }) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	if (!event.steal || !isStealKind(event.kind)) return null;
	const jungler = event.steal.jungler;
	// The thief plays on the side that was not holding the objective.
	const side = event.steal.controllingSide === "blue" ? "red" : "blue";
	return (
		<p className="flex flex-wrap items-center gap-x-1.5">
			<StealTag />
			<Trans
				t={t}
				i18nKey={`draft.result.steal.${event.kind}`}
				values={{
					player: playerProfile(options, jungler)?.handle ?? jungler,
					team: teamName(options, game[event.steal.controllingSide]),
				}}
				components={{
					player: (
						<b
							data-side={side}
							className={side === "blue" ? "text-side-blue" : "text-side-red"}
						/>
					),
				}}
			/>
		</p>
	);
}

/** The objectives stolen from the pit (#1015, #1065), when there are any. */
function Steals({ game }: { game: GameResult }) {
	const { t } = useTranslation();
	const steals = game.steals ?? [];
	if (steals.length === 0) return null;
	return (
		<ol
			aria-label={t("draft.result.steals.name")}
			className="divide-y divide-line border-line border-t px-4"
		>
			{steals.map((event, i) => (
				<li
					// biome-ignore lint/suspicious/noArrayIndexKey: the events keep the core's order
					key={i}
					className="flex gap-3 py-[clamp(6px,1.2vh,16px)] leading-[1.4] short:py-1"
				>
					<time className="w-15 shrink-0 font-bold font-display text-action tabular-nums">
						{eventClock(event)}
					</time>
					<div className="flex items-center gap-1.5 font-semibold">
						{isObjectiveKind(event.kind) && (
							<MapIcon kind={event.kind} drake={event.drake} />
						)}
						<StealLine event={event} game={game} />
					</div>
				</li>
			))}
		</ol>
	);
}

/**
 * The gold lead of the map over time (#1082), then the objectives stolen from
 * the pit (#1015, #1065) when there are any; those scroll here, not the page.
 */
function GoldPanel({ game, low }: { game: GameResult; low?: boolean }) {
	const options = useSeriesOptions();
	const steals = game.steals ?? [];
	const snapshots = game.snapshots ?? [];
	if (snapshots.length < 2 && steals.length === 0) return null;
	return (
		<section className="min-h-0 scroll-edge bg-panel text-[clamp(14px,0.95vw,20px)]">
			{snapshots.length > 1 && (
				<GoldChart
					snapshots={snapshots}
					index={snapshots.length - 1}
					names={{
						blue: teamName(options, game.blue),
						red: teamName(options, game.red),
					}}
					duration={game.duration}
					teamLabels
					// The lowest windows give the reasons of the game their height (#1784).
					className={
						low
							? "h-[clamp(111px,30vh-105px,min(24vh,280px))]"
							: "h-[clamp(138px,62vh-308px,min(24vh,280px))]"
					}
				/>
			)}
			<Steals game={game} />
		</section>
	);
}

/** One played game: stats of the ten players, differences by role and the gold chart. */
export function GameReport(props: {
	game: GameResult;
	summary: SeriesSummary | undefined;
	/** Name the winner in the stats panel; the game's own banner already does it. */
	showWinner: boolean;
	/** The team on the left, as the series header puts it; without it, blue. */
	leftTeam?: string | undefined;
	/** The user's team, to tell the result from its side. */
	mine?: string | null | undefined;
	/** The series on screen, while the core still knows its chances. */
	sessionId?: number | undefined;
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const { game } = props;
	const sides = sidesOf(game, props.leftTeam);
	const gaps = gapsOfGame(game, props.summary).map((gap) =>
		sides[0] === "red"
			? {
					...gap,
					players: [gap.players[1], gap.players[0]] as typeof gap.players,
				}
			: gap,
	);
	const chosen = useWhyVariant();
	const variant = game.disputes.length > 0 ? chosen : undefined;
	const why = {
		game,
		mine: props.mine,
		sessionId: props.sessionId,
		children: <Steals game={game} />,
	};
	return (
		// #876: the report fills the rest of the window; the stats rows share its height.
		<div className="grid min-h-0 min-w-0 flex-[1_0_auto] grid-cols-[minmax(0,1.17fr)_minmax(0,1fr)] items-stretch gap-3">
			<Stats game={game} showWinner={props.showWinner} sides={sides} />
			{/* #1016: the differences take the height the other panels leave, down to
			    200 px; past that the gold panel scrolls (#1065). At their smallest
			    scale they take 190 px, one more with some fonts (#1067). Its
			    content never sets the height: the stats do (#380). The column fills
			    a box of its own, so its panels know the height they share. */}
			<div className="relative min-h-0">
				<div className="absolute inset-0 flex flex-col gap-3">
					{variant === "B" && <VariantB {...why} />}
					<GapsTable
						gaps={gaps}
						options={options}
						sideOf={(team) => (team === game.blue ? "blue" : "red")}
						leftSide={sides[0]}
						name={t("draft.result.gaps.name")}
						className="min-h-[200px] flex-1"
					/>
					{variant === "A" && <VariantA {...why} />}
					{(!variant || variant === "B") && (
						<GoldPanel game={game} low={variant === "B"} />
					)}
					{variant === "C" && <VariantC {...why} />}
				</div>
			</div>
		</div>
	);
}
