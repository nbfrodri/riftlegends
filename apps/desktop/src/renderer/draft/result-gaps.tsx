import type { Role, SeriesOptions } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { StatIcon } from "../assets/stat-icon";
import { useGoldFormat } from "../match/scoreboard";
import { PlayerPortrait } from "./board/player-card";
import { ChampionPortrait } from "./champion-portrait";
import type { LanePlayer, RoleGap } from "./result-data";
import { championLabel, playerProfile, teamName } from "./session";

type Side = "blue" | "red";

const numbers = (language: string) =>
	new Intl.NumberFormat(language, { maximumFractionDigits: 1 });

const handleOf = (options: SeriesOptions, player: string) =>
	playerProfile(options, player)?.handle ?? player;

/** A full bar is the biggest lead of the table, and at least this much. */
const MIN_SCALE = { rating: 10, gold: 1000 };

/**
 * Photo (silhouette without one) with the champion as a badge on its inner
 * corner, then the handle in its team's colour (#1088): pictures on the outer edge, mirrored on
 * the right, as in the face-to-face (#433).
 */
function Player(props: {
	lane: LanePlayer;
	options: SeriesOptions;
	edge: "left" | "right";
	side: Side;
}) {
	const handle = handleOf(props.options, props.lane.player);
	const champion = championLabel(props.options, props.lane.champion);
	const left = props.edge === "left";
	const parts = [
		<span key="photo" className="relative flex">
			<PlayerPortrait
				id={props.lane.player}
				handle={handle}
				size="h-(--photo) w-[calc(var(--photo)*0.77)]"
			/>
			<span
				className={`absolute bottom-0 flex ring-2 ring-panel [&_[role=img]]:size-[calc(var(--photo)*0.5)] ${left ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2"}`}
			>
				<ChampionPortrait
					id={props.lane.champion}
					label={champion}
					size="compact"
				/>
			</span>
		</span>,
		<Tooltip key="name" heading={handle} content={champion}>
			<span className={`min-w-0 ${left ? "text-left" : "text-right"}`}>
				<span
					data-side={props.side}
					className="block truncate font-bold text-(--side) leading-[1.25]"
				>
					{handle}
				</span>
				<span
					aria-hidden="true"
					className="block truncate text-[0.9em] text-muted leading-[1.2]"
				>
					{champion}
				</span>
			</span>
		</Tooltip>,
	];
	return (
		<td className="px-0.5 py-0">
			<span
				className={`grid items-center gap-[calc(var(--u)*1.05)] ${left ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_auto]"}`}
			>
				{left ? parts : parts.reverse()}
			</span>
		</td>
	);
}

/**
 * One line of the centre, in five fixed columns shared by every row (#1016):
 * each side's amount, its bar track, and the icon in the middle. The leader's
 * bar grows outwards from the icon with the amount, unsigned, beyond its
 * track. A tie has no bar and says so next to the icon. Screen readers hear
 * `spoken` instead.
 */
function Lead(props: {
	metric: "rating" | "gold";
	icon: ReactNode;
	side: Side | null;
	/** The side shown on the left. */
	left: Side;
	/** Bar width, 0 to 100. */
	width: number;
	text: string;
	spoken: string;
}) {
	const { t } = useTranslation();
	const right: Side = props.left === "blue" ? "red" : "blue";
	const amount = (side: Side) =>
		props.side === side ? (
			<span
				aria-hidden="true"
				data-amount={props.metric}
				data-side={side}
				className={`truncate font-bold text-(--side) ${side === props.left ? "text-right" : "text-left"}`}
			>
				{props.text}
			</span>
		) : (
			<span />
		);
	const track = (side: Side) => (
		<span
			className={`flex h-[0.45em] ${side === props.left ? "justify-end" : ""}`}
		>
			{props.side === side && (
				<span
					data-bar={props.metric}
					data-side={side}
					className="h-full bg-(--side)"
					style={{ width: `${Math.max(8, Math.min(100, props.width))}%` }}
				/>
			)}
		</span>
	);
	return (
		<span className="grid grid-cols-[minmax(0,1fr)_var(--track)_1.3em_var(--track)_minmax(0,1fr)] items-center gap-x-[0.35em] leading-[1.3]">
			{amount(props.left)}
			{track(props.left)}
			<span
				aria-hidden="true"
				className="flex justify-center [&_img]:size-[1.15em] [&_svg]:size-[1.15em]"
			>
				{props.icon}
			</span>
			{track(right)}
			{props.side ? (
				amount(right)
			) : (
				<span aria-hidden="true" className="truncate text-left text-muted">
					{t("draft.result.gaps.even")}
				</span>
			)}
			<span className="sr-only">{props.spoken}</span>
		</span>
	);
}

/**
 * The differences by role, mirrored as the face-to-face (#507): the first
 * team's player on the left and the second's on the right, each with their
 * rating; in the centre, the role and two bars, rating and gold, that grow
 * towards the side ahead. Amounts carry no sign; screen readers hear who
 * leads whom. The role with the biggest rating gap is highlighted; the gaps
 * over the core's threshold are named in the call-out.
 */
const ROLE_COUNT = 5;

export function GapsTable(props: {
	gaps: readonly RoleGap[];
	options: SeriesOptions;
	/** Colour of a team: a side in a game, the first or second team in a series. */
	sideOf: (team: string) => Side;
	/** The side on the left, blue unless the series puts the other team there. */
	leftSide?: Side;
	name: string;
	/** Layout classes from the screen; the panel takes the height it is given. */
	className?: string;
}) {
	const { t, i18n } = useTranslation();
	const format = numbers(i18n.language);
	const goldFormat = useGoldFormat();
	const roleLabel = (role: Role) => t(`draft.roles.role.${role}`);
	const flagged = props.gaps.filter((gap) => gap.gap);
	const roles = new Intl.ListFormat(i18n.language, {
		style: "long",
		type: "conjunction",
	}).format(flagged.map((gap) => roleLabel(gap.role)));
	// Four or five roles would wrap the line and grow the panel at 1280×720:
	// say "every role" or "every role but one" instead (#339).
	const calm = props.gaps.filter((gap) => !gap.gap);
	const gapCall = () =>
		flagged.length === 0
			? t("draft.result.gaps.none")
			: props.gaps.length === ROLE_COUNT && calm.length === 0
				? t("draft.result.gaps.all")
				: props.gaps.length === ROLE_COUNT && calm.length === 1
					? t("draft.result.gaps.allBut", {
							role: roleLabel((calm[0] as RoleGap).role),
						})
					: t("draft.result.gaps.call", { roles });
	const left = props.leftSide ?? "blue";
	const scale = {
		rating: Math.max(MIN_SCALE.rating, ...props.gaps.map((g) => g.points)),
		gold: Math.max(MIN_SCALE.gold, ...props.gaps.map((g) => Math.abs(g.gold))),
	};
	const biggest = props.gaps.reduce<RoleGap | undefined>(
		(best, gap) => (gap.points > (best?.points ?? 0) ? gap : best),
		undefined,
	);
	const [first, second] = props.gaps[0]?.players ?? [];
	const ratingHeader = (key: string) => (
		<th key={key} scope="col" className="px-0.5 text-center font-normal">
			{t("draft.result.gaps.rating")}
		</th>
	);
	const teamHeader = (lane: LanePlayer | undefined, align: string) =>
		lane && (
			<th
				scope="col"
				data-side={props.sideOf(lane.team)}
				className={`truncate px-1.5 font-bold text-(--side) ${align}`}
			>
				{teamName(props.options, lane.team)}
			</th>
		);

	return (
		// #1016: a size container; its height shares out the five rows and its
		// width keeps the names whole. #1083: one unit (--u) sizes the text, and
		// photos and bar tracks are multiples of it, so all three scale together.
		<section
			className={`flex min-h-0 flex-col bg-panel px-3 py-3 [container-type:size] short:py-2 [--u:clamp(12px,min(5cqh,2.3cqw),30px)] [--photo:calc(var(--u)*2.5)] [--track:calc(var(--u)*1.9)] [&_[data-side=blue]]:[--side:var(--color-side-blue)] [&_[data-side=red]]:[--side:var(--color-side-red)] ${props.className ?? ""}`}
		>
			<div className="flex items-baseline justify-between gap-2">
				<h2 className="whitespace-nowrap font-bold font-display text-[clamp(19px,1.3vw,28px)] leading-tight tracking-heading">
					{t("draft.result.gaps.title")}
				</h2>
				<strong
					className={`text-right text-[clamp(13px,0.9vw,18px)] ${flagged.length > 0 ? "text-action" : "text-muted"}`}
				>
					{gapCall()}
				</strong>
			</div>
			<table
				aria-label={props.name}
				className="mt-0.5 w-full flex-1 table-fixed text-(length:--u) tabular-nums"
			>
				{/* Percentages, so the centre column keeps its place in every row. */}
				<colgroup>
					<col className="w-[25.5%]" />
					<col className="w-[6.5%]" />
					<col className="w-[36%]" />
					<col className="w-[6.5%]" />
					<col className="w-[25.5%]" />
				</colgroup>
				{/* Visually hidden to fit 1280×720: the rows mirror the page header (#507). */}
				<thead className="sr-only">
					<tr>
						{teamHeader(first, "text-left")}
						{ratingHeader("rating-first")}
						<th scope="col" className="text-center font-normal">
							{t("draft.result.gaps.difference")}
						</th>
						{ratingHeader("rating-second")}
						{teamHeader(second, "text-right")}
					</tr>
				</thead>
				<tbody>
					{/* biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748 */}
					{props.gaps.map((gap) => {
						const [a, b] = gap.players;
						const handle = (lane: LanePlayer) =>
							handleOf(props.options, lane.player);
						const otherOf = (lane: LanePlayer) => (lane === a ? b : a);
						const sideOf = (lane: LanePlayer | null) =>
							lane ? props.sideOf(lane.team) : null;
						const ratingLeader =
							gap.team === null ? null : gap.team === a.team ? a : b;
						// The gold is the rating leader's (the first team's on a tie): positive if it has more.
						const goldBase = ratingLeader ?? a;
						const goldLeader =
							gap.gold === 0
								? null
								: gap.gold > 0
									? goldBase
									: otherOf(goldBase);
						const gold = goldFormat.format(Math.abs(gap.gold));
						const points = format.format(gap.points);
						const isBiggest = gap === biggest;
						return (
							<tr
								key={gap.role}
								data-role={gap.role}
								data-gap={gap.gap}
								data-biggest={isBiggest || undefined}
								className={`border-line border-t ${isBiggest ? "bg-surface outline outline-action -outline-offset-1" : ""}`}
							>
								<Player
									lane={a}
									options={props.options}
									edge="left"
									side={props.sideOf(a.team)}
								/>
								<td
									className={`px-0.5 text-center text-[1.2em] ${ratingLeader === a ? "font-bold" : "text-muted"}`}
								>
									{format.format(a.rating)}
								</td>
								<th scope="row" className="px-1 py-0 font-normal text-[0.9em]">
									<span className="sr-only">
										{roleLabel(gap.role)}
										{isBiggest && `, ${t("draft.result.gaps.biggest")}`}
									</span>
									<span className="grid gap-[0.2em]">
										<Lead
											left={left}
											metric="rating"
											icon={<GameRoleIcon role={gap.role} size={16} />}
											side={sideOf(ratingLeader)}
											width={(100 * gap.points) / scale.rating}
											text={t("draft.result.gaps.points", {
												count: gap.points,
												points,
											})}
											spoken={
												ratingLeader
													? t("draft.result.gaps.above", {
															count: gap.points,
															points,
															leader: handle(ratingLeader),
															other: handle(otherOf(ratingLeader)),
														})
													: t("draft.result.gaps.evenRating")
											}
										/>
										<Lead
											left={left}
											metric="gold"
											icon={<StatIcon stat="gold" size={12} />}
											side={sideOf(goldLeader)}
											width={(100 * Math.abs(gap.gold)) / scale.gold}
											text={t("draft.match.goldDiff", { amount: gold })}
											spoken={
												goldLeader
													? t("draft.result.gaps.moreGold", {
															amount: gold,
															leader: handle(goldLeader),
															other: handle(otherOf(goldLeader)),
														})
													: t("draft.result.gaps.evenGold")
											}
										/>
									</span>
								</th>
								<td
									className={`px-0.5 text-center text-[1.2em] ${ratingLeader === b ? "font-bold" : "text-muted"}`}
								>
									{format.format(b.rating)}
								</td>
								<Player
									lane={b}
									options={props.options}
									edge="right"
									side={props.sideOf(b.team)}
								/>
							</tr>
						);
					})}
				</tbody>
			</table>
		</section>
	);
}
