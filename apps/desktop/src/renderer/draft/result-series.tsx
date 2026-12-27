import type { SeriesSummary } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { kdaRatio } from "../competition/team/team-text";
import { namedKind } from "../match/event-title";
import { ScoreText } from "../score-text";
import { scoreText } from "../series-order";
import { PlayerPortrait } from "./board/player-card";
import { ChampionPortrait } from "./champion-portrait";
import { ResultCrest } from "./result-crest";
import {
	clock,
	eventClock,
	type GameResult,
	gapsOfSeries,
	percent,
	sideIn,
} from "./result-data";
import { Victory } from "./result-game";
import { GapsTable } from "./result-gaps";
import { SeriesWins } from "./series-wins";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";
import type { SeriesRules } from "./session-facts";

/**
 * The series banner: the winner with its logo and the final score (#437), in
 * the series' order (#1499), each team in the colour of its last map's side.
 */
export function SeriesBanner(props: {
	games: readonly GameResult[];
	/** What the banner offers next to the score (a new series in the quick draft). */
	action?: ReactNode;
	/**
	 * With the format, the score is segmented lanes (#873); without it (the
	 * competition's series view), the number alone.
	 */
	format?: SeriesRules["format"] | undefined;
	/** The two teams left to right, the user's first. */
	teams: readonly [string, string];
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const last = props.games.at(-1);
	if (!last) return null;
	const winsOf = (team: string) =>
		props.games.filter((game) => game.winner === team).length;
	const [left, right] = props.teams;
	return (
		<Victory
			label={t("draft.result.series.winner")}
			title={t("draft.result.victory", {
				team: teamName(options, last.winner),
			})}
			side={sideIn(last, last.winner)}
			crest={<ResultCrest team={last.winner} className="h-12 w-16" />}
		>
			<div className="flex items-center gap-6">
				{props.format ? (
					<SeriesWins
						format={props.format}
						left={{
							name: teamName(options, left),
							wins: winsOf(left),
							side: sideIn(last, left),
						}}
						right={{
							name: teamName(options, right),
							wins: winsOf(right),
							side: sideIn(last, right),
						}}
						resultCrests={{
							left: <ResultCrest team={left} className="h-8 w-10" />,
							right: <ResultCrest team={right} className="h-8 w-10" />,
						}}
					/>
				) : (
					<span
						role="img"
						aria-label={t("draft.result.series.score", {
							left: teamName(options, left),
							leftWins: winsOf(left),
							right: teamName(options, right),
							rightWins: winsOf(right),
						})}
						className="inline-flex items-center gap-3.5"
					>
						<ResultCrest team={left} className="h-8 w-10" />
						<strong className="whitespace-nowrap font-display text-[28px] tabular-nums">
							{scoreText(winsOf(left), winsOf(right))}
						</strong>
						<ResultCrest team={right} className="h-8 w-10" />
					</span>
				)}
				{props.action}
			</div>
		</Victory>
	);
}

/** The MVP of a series: always of its winner (#437). */
export function Mvp(props: {
	mvp: NonNullable<SeriesSummary["mvp"]>;
	games: readonly GameResult[];
	/** The colour of the MVP's team on this screen; by default its side in the last map. */
	side?: "blue" | "red";
}) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const { mvp } = props;
	const side =
		props.side ?? (props.games.at(-1)?.blue === mvp.team ? "blue" : "red");
	const player = playerProfile(options, mvp.player);
	const role = props.games[0]?.lines.find((l) => l.player === mvp.player)?.role;
	const stats = [
		{
			label: t("draft.result.mvp.rating"),
			value: (
				<>{new Intl.NumberFormat(i18n.language).format(mvp.rating / 10)}</>
			),
		},
		{
			label: t("draft.result.mvp.kda"),
			value: (
				<Tooltip content={`${mvp.kills}/${mvp.deaths}/${mvp.assists}`}>
					<span>{kdaRatio(mvp, i18n.language)}</span>
				</Tooltip>
			),
		},
		{
			label: t("draft.result.mvp.share"),
			value: t("draft.result.percent", { value: percent(mvp.participation) }),
		},
	];
	return (
		<section
			aria-label={t("draft.result.mvp.name")}
			className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-5 bg-panel px-5 py-2`}
		>
			<PlayerPortrait id={mvp.player} handle={player?.handle ?? mvp.player} />
			<div className="min-w-0">
				<p className="font-semibold text-[12px] text-muted uppercase tracking-[0.055em]">
					{t("draft.result.mvp.label")}
				</p>
				<h2
					data-side={side}
					className={`mt-2 flex items-baseline gap-2.5 font-bold font-display text-[28px] leading-none tracking-heading ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
				>
					{role && (
						<span className="flex self-center">
							<GameRoleIcon role={role} size={24} />
						</span>
					)}
					{player?.handle ?? mvp.player}
				</h2>
				<ul className="mt-2 flex gap-2">
					{mvp.champions.map((champion, i) => {
						const name = championLabel(options, champion);
						const game = props.games[i]?.game ?? i + 1;
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: one icon per map, in map order.
							<li key={i} className="flex">
								<Tooltip
									heading={name}
									content={t("draft.score.game", { game })}
								>
									<span className="relative flex">
										<ChampionPortrait
											id={champion}
											label={t("draft.result.mvp.champion", {
												champion: name,
												game,
											})}
											size="card"
										/>
										<span
											aria-hidden="true"
											className="absolute right-0 bottom-0 bg-canvas px-1 font-bold text-[11px] leading-tight"
										>
											{game}
										</span>
									</span>
								</Tooltip>
							</li>
						);
					})}
				</ul>
			</div>
			<dl className="grid grid-cols-[repeat(3,auto)] gap-8 border-line border-l py-1 pl-8">
				{stats.map((stat) => (
					<div key={stat.label}>
						<dt className="text-[13px] text-muted">{stat.label}</dt>
						<dd className="whitespace-nowrap font-bold font-display text-[26px] leading-tight">
							{stat.value}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}

/** «Baron for Forge»; a dragon says its type, or the soul it completed (#913). */
function eventText(
	event: GameResult["disputes"][number],
	team: string,
	t: Translate,
) {
	if (event.kind === "dragon" && event.drake)
		return t("draft.match.drake.for", {
			name: t(
				event.soul
					? `draft.match.drake.soulTitle.${event.drake}`
					: `draft.match.drake.title.${event.drake}`,
			),
			team,
		});
	return t(`draft.result.event.${namedKind(event)}`, { team });
}

/** The decisive dispute that weighed the most, as the core ranked them. */
function KeyMoment({ game }: { game: GameResult }) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const event = game.disputes[0];
	if (!event) return <span className="text-muted">–</span>;
	const text = eventText(event, teamName(options, game[event.side]), t);
	// Inline flow: the text follows the time and wraps under it, whole (#536).
	return (
		<span className="block text-[0.93em] leading-[1.15] [overflow-wrap:anywhere]">
			<time className="mr-1.5 font-bold text-action">{eventClock(event)}</time>
			{isObjectiveKind(event.kind) && (
				<span className="mr-1.5 inline-flex align-text-bottom">
					<MapIcon kind={event.kind} drake={event.drake} size="size-4" />
				</span>
			)}
			{text}
		</span>
	);
}

/** Map by map: the winner with its logo, the running score, the key moment and the length. */
function Recap(props: {
	games: readonly GameResult[];
	onOpen: (game: number) => void;
	teams: readonly [string, string];
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const { games } = props;
	// The series' order in every row; each winner in the side it played.
	const [teamA, teamB] = props.teams;
	let winsA = 0;
	let winsB = 0;
	const cell = "px-1.5 py-0.5";
	return (
		<section className="flex flex-col self-start bg-panel px-4 py-2 text-[clamp(14px,0.95vw,20px)]">
			<h2 className="font-bold font-display text-[clamp(19px,1.3vw,28px)] leading-tight tracking-heading">
				{t("draft.result.recap.title")}
			</h2>
			{/* #1081: the panel is as tall as its rows, whatever the number of maps. */}
			<table
				aria-label={t("draft.result.recap.name")}
				className="mt-1 w-full table-fixed leading-[1.45] tabular-nums"
			>
				<thead className="text-left text-muted">
					<tr className="h-0">
						<th scope="col" className={`w-[3.6em] font-normal ${cell}`}>
							{t("draft.result.recap.map")}
						</th>
						<th scope="col" className={`w-[24%] font-normal ${cell}`}>
							{t("draft.result.recap.winner")}
						</th>
						<th scope="col" className={`w-[4.2em] font-normal ${cell}`}>
							{t("draft.result.recap.score")}
						</th>
						<th scope="col" className={`font-normal ${cell}`}>
							{t("draft.result.recap.moment")}
						</th>
						<th scope="col" className={`w-[4.6em] font-normal ${cell}`}>
							{t("draft.result.recap.duration")}
						</th>
						<th scope="col" className={`w-[5em] ${cell}`}>
							<span className="sr-only">{t("draft.result.recap.open")}</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{games.map((game) => {
						if (game.winner === teamA) winsA += 1;
						else winsB += 1;
						const winner = teamName(options, game.winner);
						const side = sideIn(game, game.winner);
						return (
							<tr key={game.game} className="border-line border-t">
								<th scope="row" className={`text-left ${cell}`}>
									{game.game}
								</th>
								<td className={cell}>
									<span className="flex min-w-0 items-center gap-2">
										<ResultCrest team={game.winner} className="h-5 w-7" />
										<Tooltip content={winner}>
											<span
												data-winner
												data-side={side}
												className={`min-w-0 truncate font-bold ${side === "blue" ? "text-side-blue" : "text-side-red"}`}
											>
												{winner}
											</span>
										</Tooltip>
									</span>
								</td>
								<td className={`font-bold ${cell}`}>
									<span className="sr-only">
										{t("draft.result.recap.scoreOf", {
											a: teamName(options, teamA),
											b: teamName(options, teamB),
										})}
									</span>
									<ScoreText left={winsA} right={winsB} />
								</td>
								<td className="px-1.5 py-0.5">
									<KeyMoment game={game} />
								</td>
								<td className={`text-muted ${cell}`}>{clock(game.duration)}</td>
								<td className="px-1.5 py-1.5">
									<Button
										variant="secondary"
										className="ml-auto flex px-3 py-[3px]"
										aria-label={t("draft.result.recap.view", {
											game: game.game,
										})}
										onClick={() => props.onOpen(game.game)}
									>
										{t("draft.result.recap.viewShort")}
									</Button>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</section>
	);
}

/** The "Full series" tab: the MVP above, then the map-by-map recap and the mean differences by role. */
export function SeriesReport(props: {
	games: readonly GameResult[];
	summary: SeriesSummary | undefined;
	onOpen: (game: number) => void;
	/** The two teams left to right, the user's first (#1499). */
	teams: readonly [string, string];
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const [teamA] = props.teams;
	const last = props.games.at(-1);
	// A whole series has no one side: each team keeps its last map's colour.
	const sideOf = (team: string) => (last ? sideIn(last, team) : "blue");
	return (
		<div className="flex min-h-0 min-w-0 flex-[1_0_auto] flex-col gap-3">
			{props.summary?.mvp && (
				<Mvp
					mvp={props.summary.mvp}
					games={props.games}
					side={sideOf(props.summary.mvp.team)}
				/>
			)}
			<div className="grid min-h-0 flex-[1_0_auto] grid-cols-2 items-stretch gap-3">
				<Recap games={props.games} onOpen={props.onOpen} teams={props.teams} />
				<GapsTable
					gaps={gapsOfSeries(props.games, props.summary, teamA)}
					options={options}
					sideOf={sideOf}
					leftSide={sideOf(teamA)}
					name={t("draft.result.gaps.name")}
				/>
			</div>
		</div>
	);
}
