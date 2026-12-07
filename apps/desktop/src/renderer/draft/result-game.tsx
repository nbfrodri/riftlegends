import type { SeriesSummary } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { StealTag } from "../match/steal-note";
import {
	clock,
	eventClock,
	type GameResult,
	gapsOfGame,
	sidesOf,
	topCauses,
} from "./result-data";
import { GapsTable } from "./result-gaps";
import { Stats } from "./result-stats";
import { playerProfile, teamName, useSeriesOptions } from "./session";

/** Winner banner shared by map and series results. */
export function Victory(props: {
	label: string;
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
					<p className="mb-1 font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
						{props.label}
					</p>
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

/** Cause keys are the core's: a known one reads as a phrase, any other as it is. */
const causePhrase = (t: ReturnType<typeof useTranslation>["t"], key: string) =>
	t(`draft.result.cause.${key}` as "draft.result.cause.macro", {
		defaultValue: key,
	});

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
	return (
		<p className="flex flex-wrap items-center gap-x-1.5">
			<StealTag />
			{t(`draft.result.steal.${event.kind}`, {
				player: playerProfile(options, jungler)?.handle ?? jungler,
				team: teamName(options, game[event.steal.controllingSide]),
			})}
		</p>
	);
}

function Disputes({ game }: { game: GameResult }) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const extra = (game.steals ?? []).filter((e) => !game.disputes.includes(e));
	const list = new Intl.ListFormat(i18n.language, {
		style: "long",
		type: "conjunction",
	});
	return (
		// #1065: steals beyond the three disputes scroll here, not the page.
		<section className="min-h-0 scroll-edge bg-panel px-4 py-3 text-[clamp(14px,0.95vw,20px)] short:py-2.5">
			<h2 className="font-bold font-display text-[clamp(19px,1.3vw,28px)] leading-tight tracking-heading">
				{t("draft.result.decisive.title")}
			</h2>
			<ol
				aria-label={t("draft.result.decisive.name")}
				className="mt-1 divide-y divide-line"
			>
				{game.disputes.map((event, i) => {
					const team = teamName(options, game[event.side]);
					const causes = topCauses(event).map((key) => causePhrase(t, key));
					return (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: the core's order is the identity
							key={i}
							className="flex gap-3 py-[clamp(6px,1.2vh,16px)] leading-[1.4] short:py-1"
						>
							<time className="w-15 shrink-0 font-bold font-display text-action tabular-nums">
								{eventClock(event)}
							</time>
							<div>
								<h3 className="flex items-center gap-1.5 font-semibold">
									{isObjectiveKind(event.kind) && <MapIcon kind={event.kind} />}
									{t(`draft.result.event.${event.kind}`, { team })}
								</h3>
								<StealLine event={event} game={game} />
								{causes.length > 0 && (
									<p className="mt-0.5 text-[0.93em] text-muted leading-[1.4]">
										{t("draft.result.because", {
											team,
											causes: list.format(causes),
										})}
									</p>
								)}
							</div>
						</li>
					);
				})}
			</ol>
			{extra.length > 0 && (
				<ol
					aria-label={t("draft.result.steals.name")}
					className="divide-y divide-line border-line border-t"
				>
					{extra.map((event, i) => (
						<li
							// biome-ignore lint/suspicious/noArrayIndexKey: the events keep the core's order
							key={i}
							className="flex gap-3 py-[clamp(6px,1.2vh,16px)] leading-[1.4] short:py-1"
						>
							<time className="w-15 shrink-0 font-bold font-display text-action tabular-nums">
								{clock((event.minute - 1) * 60 + event.second)}
							</time>
							<div className="flex items-center gap-1.5 font-semibold">
								{isObjectiveKind(event.kind) && <MapIcon kind={event.kind} />}
								<StealLine event={event} game={game} />
							</div>
						</li>
					))}
				</ol>
			)}
		</section>
	);
}

/** One played game: stats of the ten players, differences by role and the decisive disputes. */
export function GameReport(props: {
	game: GameResult;
	summary: SeriesSummary | undefined;
	/** Name the winner in the stats panel; the game's own banner already does it. */
	showWinner: boolean;
	/** The team on the left, as the series header puts it; without it, blue. */
	leftTeam?: string | undefined;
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
	return (
		// #876: the report fills the rest of the window; the stats rows share its height.
		<div className="grid min-h-0 min-w-0 flex-[1_0_auto] grid-cols-[minmax(0,1.17fr)_minmax(0,1fr)] items-stretch gap-3">
			<Stats game={game} showWinner={props.showWinner} sides={sides} />
			{/* #1016: the differences take the height the disputes leave, down to
			    200 px; past that the disputes scroll (#1065). At their smallest
			    scale they take 190 px, one more with some fonts (#1067). Its
			    content never sets the height: the stats do (#380). The grid fills
			    a box of its own, so its rows know the height they share. */}
			<div className="relative min-h-0">
				<div className="absolute inset-0 grid grid-rows-[minmax(200px,1fr)_minmax(0,auto)] gap-3">
					<GapsTable
						gaps={gaps}
						options={options}
						sideOf={(team) => (team === game.blue ? "blue" : "red")}
						leftSide={sides[0]}
						name={t("draft.result.gaps.name")}
						className="min-h-[200px]"
					/>
					<Disputes game={game} />
				</div>
			</div>
		</div>
	);
}
