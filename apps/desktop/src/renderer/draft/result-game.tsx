import type { SeriesSummary } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { SpellIcon } from "../assets/spell-icon";
import { type Stat, StatIcon } from "../assets/stat-icon";
import { StealTag } from "../match/steal-note";
import { ChampionPortrait } from "./champion-portrait";
import { CountryFlag } from "./country-flag";
import { ResultCrest } from "./result-crest";
import {
	clock,
	eventClock,
	type GameResult,
	gapsOfGame,
	percent,
	topCauses,
} from "./result-data";
import { GapsTable } from "./result-gaps";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";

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

const statIcons = {
	kda: "kda",
	gold: "gold",
	damage: "damage",
} as const satisfies Record<string, Stat>;

const TIERS = [5, 4, 3, 2] as const;

/** The player's best streak, with every streak listed in words. */
function MultikillBadge({
	streaks,
	player,
}: {
	streaks: GameResult["multikills"];
	player: string;
}) {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const mine = (streaks ?? []).filter((s) => s.killer === player);
	if (mine.length === 0) return null;
	const found = TIERS.flatMap((tier) => {
		const count = mine.filter((s) => s.count === tier).length;
		return count === 0 ? [] : [{ tier, count }];
	});
	const parts = found.map(({ tier, count }) => {
		const label = t(`draft.result.multikillShort.${tier}`);
		return count > 1
			? t("draft.result.multikillTimes", { label, count })
			: label;
	});
	const best = found[0] as (typeof found)[number];
	const chip = best.count > 1 ? `${best.tier} ×${best.count}` : `${best.tier}`;
	const all = new Intl.ListFormat(language, {
		style: "long",
		type: "conjunction",
	}).format(parts);
	return (
		<Tooltip content={all}>
			<span
				role="img"
				aria-label={t("draft.result.multikillsOf", { list: all })}
				data-badge={chip}
				className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-action px-1 font-bold text-[11px] text-action leading-4 after:content-[attr(data-badge)]"
			>
				<Swords aria-hidden size={11} />
			</span>
		</Tooltip>
	);
}

/** How many objectives the jungler stole this game (#1015). */
function StealBadge({ game, player }: { game: GameResult; player: string }) {
	const { t } = useTranslation();
	const count = (game.steals ?? []).filter(
		(e) => e.steal?.jungler === player,
	).length;
	if (count === 0) return null;
	const label = t("draft.result.stealsOf", { count });
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				data-badge={count}
				className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-action py-px pr-1 pl-px font-bold text-[11px] text-action leading-4 after:content-[attr(data-badge)]"
			>
				<SpellIcon spell="smite" size="size-3.5" />
			</span>
		</Tooltip>
	);
}

function Stats({
	game,
	showWinner,
}: {
	game: GameResult;
	showWinner: boolean;
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const grouped = new Intl.NumberFormat(i18n.language);
	const victory = t("draft.result.victory", {
		team: teamName(options, game.winner),
	});
	const headers = [
		"player",
		"champion",
		"kda",
		"gold",
		"damage",
		"vision",
		"share",
	] as const;
	return (
		<section className="flex min-h-0 flex-col bg-panel px-3 py-3 short:py-2">
			<div className="flex flex-wrap items-center justify-between gap-x-4">
				<p className="font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
					{t("draft.result.game.label", {
						game: game.game,
						duration: clock(game.duration),
						blue: game.kills.blue,
						red: game.kills.red,
					})}
				</p>
				{showWinner && (
					<h2
						aria-label={victory}
						className={
							game.winner === game.blue ? "text-side-blue" : "text-side-red"
						}
					>
						<ResultCrest
							team={game.winner}
							className="h-6 w-9"
							label={victory}
						/>
					</h2>
				)}
			</div>
			<table
				aria-label={t("draft.result.stats.name", { game: game.game })}
				className="mt-2 w-full flex-1 whitespace-nowrap text-[clamp(13px,0.85vw,18px)] tabular-nums"
			>
				<thead className="bg-surface text-muted">
					<tr>
						{headers.map((key, i) => (
							<th
								key={key}
								scope="col"
								className={`px-1.5 py-1 font-normal ${i < 2 ? "w-px text-left" : "text-center"}`}
							>
								{key === "vision" ? (
									// The icon alone, so the champion keeps its room at 1280×720 (#510).
									<Tooltip content={t("draft.result.stats.vision")}>
										<span className="inline-flex items-center">
											<StatIcon stat="vision" size={16} />
											<span className="sr-only">
												{t("draft.result.stats.vision")}
											</span>
										</span>
									</Tooltip>
								) : key === "share" ? (
									// Short, with the full name in the tooltip, so long champion names fit (#524).
									<Tooltip content={t("draft.result.stats.share")}>
										<span>
											<span aria-hidden="true">
												{t("draft.result.stats.shareShort")}
											</span>
											<span className="sr-only">
												{t("draft.result.stats.share")}
											</span>
										</span>
									</Tooltip>
								) : (
									<span className="inline-flex items-center gap-0.5">
										{key in statIcons && (
											<StatIcon
												stat={statIcons[key as keyof typeof statIcons]}
												size={16}
											/>
										)}
										{t(`draft.result.stats.${key}`)}
									</span>
								)}
							</th>
						))}
						<th scope="col" className="px-1.5 py-1 text-center font-normal">
							{t("draft.result.stats.rating")}
						</th>
					</tr>
				</thead>
				{(["blue", "red"] as const).map((side) => (
					<tbody key={side} aria-label={teamName(options, game[side])}>
						<tr className="h-0 border-line border-b bg-surface">
							<th
								scope="rowgroup"
								colSpan={8}
								className="px-1.5 py-0.5 text-left"
							>
								<span
									className={`flex items-center gap-2 ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
								>
									<ResultCrest team={game[side]} className="h-5 w-7" />
									{teamName(options, game[side])}
								</span>
							</th>
						</tr>
						{game.lines
							.filter((line) => line.side === side)
							.map((line) => {
								const player = playerProfile(options, line.player);
								return (
									<tr key={line.player} className="border-line border-b">
										<th
											scope="row"
											className="px-1.5 py-1 text-left font-semibold"
										>
											<span
												className={`flex items-center gap-1 whitespace-nowrap ${line.side === "blue" ? "text-side-blue" : "text-side-red"}`}
											>
												<GameRoleIcon role={line.role} size={16} />
												<span className="flex w-[18px] shrink-0">
													<CountryFlag country={player?.nationality} />
												</span>
												<Tooltip content={t(`draft.roles.role.${line.role}`)}>
													<span>{player?.handle ?? line.player}</span>
												</Tooltip>
												<MultikillBadge
													streaks={game.multikills}
													player={line.player}
												/>
												<StealBadge game={game} player={line.player} />
											</span>
										</th>
										<td className="px-1.5 py-1 text-left">
											<span className="flex items-center gap-1">
												<ChampionPortrait id={line.champion} size="compact" />
												<span>{championLabel(options, line.champion)}</span>
											</span>
										</td>
										<td className="px-1.5 py-1 text-center">
											{line.kills}/{line.deaths}/{line.assists}
										</td>
										<td className="px-1.5 py-1 text-center">
											{grouped.format(line.gold)}
										</td>
										<td className="px-1.5 py-1 text-center">
											{grouped.format(line.damage)}
										</td>
										<td className="px-1.5 py-1 text-center">
											{grouped.format(line.vision)}
										</td>
										<td className="px-1.5 py-1 text-center">
											{t("draft.result.percent", {
												value: percent(line.participation),
											})}
										</td>
										<td className="px-1.5 py-1 text-center font-bold">
											{line.rating}
										</td>
									</tr>
								);
							})}
					</tbody>
				))}
			</table>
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
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const { game } = props;
	return (
		// #876: the report fills the rest of the window; the stats rows share its height.
		<div className="grid min-h-0 min-w-0 flex-[1_0_auto] grid-cols-[minmax(0,1.17fr)_minmax(0,1fr)] items-stretch gap-3">
			<Stats game={game} showWinner={props.showWinner} />
			{/* #1016: the differences take the height the disputes leave, down to
			    200 px; past that the disputes scroll (#1065). At their smallest
			    scale they take 190 px, one more with some fonts (#1067). Its
			    content never sets the height: the stats do (#380). The grid fills
			    a box of its own, so its rows know the height they share. */}
			<div className="relative min-h-0">
				<div className="absolute inset-0 grid grid-rows-[minmax(200px,1fr)_minmax(0,auto)] gap-3">
					<GapsTable
						gaps={gapsOfGame(game, props.summary)}
						options={options}
						sideOf={(team) => (team === game.blue ? "blue" : "red")}
						name={t("draft.result.gaps.name")}
						className="min-h-[200px]"
					/>
					<Disputes game={game} />
				</div>
			</div>
		</div>
	);
}
