import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { SpellIcon } from "../assets/spell-icon";
import { StatIcon } from "../assets/stat-icon";
import { ChampionPortrait } from "./champion-portrait";
import { ResultCrest } from "./result-crest";
import { clock, type GameResult, percent } from "./result-data";
import {
	championLabel,
	playerProfile,
	teamName,
	useSeriesOptions,
} from "./session";

type Line = GameResult["lines"][number];
type Side = "blue" | "red";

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

/** One player of a role: role icon, champion icon and handle, the icons on the outer edge (#1079). */
function PlayerCell({ game, line }: { game: GameResult; line: Line }) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const left = line.side === "blue";
	const handle = playerProfile(options, line.player)?.handle ?? line.player;
	const parts = [
		<Tooltip key="role" content={t(`draft.roles.role.${line.role}`)}>
			<span className="flex">
				<GameRoleIcon role={line.role} size={16} />
			</span>
		</Tooltip>,
		<ChampionPortrait
			key="champion"
			id={line.champion}
			label={championLabel(options, line.champion)}
			size="compact"
		/>,
		<span key="name" className="flex min-w-0 items-center gap-1 font-semibold">
			<span className="truncate">{handle}</span>
			<MultikillBadge streaks={game.multikills} player={line.player} />
			<StealBadge game={game} player={line.player} />
		</span>,
	];
	return (
		<th
			scope="row"
			colSpan={3}
			className={`px-1.5 pt-1 pb-0 font-normal ${left ? "text-left" : "text-right"}`}
		>
			<span
				data-side={line.side}
				className={`flex items-center gap-1.5 whitespace-nowrap ${left ? "text-side-blue" : "text-side-red"} ${left ? "" : "flex-row-reverse"}`}
			>
				{parts}
			</span>
		</th>
	);
}

/** One stat of a role: the blue value on the left and the red one on the right, the higher in bold. */
function Pair({
	blue,
	red,
	lead,
}: {
	blue: ReactNode;
	red: ReactNode;
	/** Which side is ahead; undefined when the stat has no winner, as K/D/A. */
	lead: Side | "tie" | undefined;
}) {
	const half = (side: Side, value: ReactNode) => (
		<span
			data-half={side}
			className={`min-w-0 flex-1 px-1.5 ${side === "blue" ? "text-right" : "border-line border-l text-left"}`}
		>
			<span
				data-value
				{...(lead === side ? { "data-lead": "" } : {})}
				className={
					lead === side
						? "font-bold"
						: lead === undefined || lead === "tie"
							? ""
							: "text-muted"
				}
			>
				{value}
			</span>
		</span>
	);
	return (
		<td className="px-0 py-0.5">
			<span className="flex">
				{half("blue", blue)}
				{half("red", red)}
			</span>
		</td>
	);
}

const leader = (blue: number, red: number): Side | "tie" =>
	blue === red ? "tie" : blue > red ? "blue" : "red";

/** Column widths, so every role lines its pairs up under the same icon. */
const COLUMNS = ["kda", "gold", "damage", "vision", "share", "rating"] as const;
const WIDTHS = {
	kda: "w-[19%]",
	gold: "w-[19%]",
	damage: "w-[19%]",
	vision: "w-[11%]",
	share: "w-[16%]",
	rating: "w-[16%]",
} as const satisfies Record<(typeof COLUMNS)[number], string>;

function ColumnHeader({ column }: { column: (typeof COLUMNS)[number] }) {
	const { t } = useTranslation();
	const name = t(`draft.result.stats.${column}`);
	if (column === "vision") {
		return (
			// The icon alone, named for screen readers and in the tooltip (#510).
			<Tooltip content={name}>
				<span className="inline-flex items-center">
					<StatIcon stat="vision" size={16} />
					<span className="sr-only">{name}</span>
				</span>
			</Tooltip>
		);
	}
	if (column === "share") {
		return (
			// Short, with the full name in the tooltip (#524).
			<Tooltip content={name}>
				<span>
					<span aria-hidden="true">{t("draft.result.stats.shareShort")}</span>
					<span className="sr-only">{name}</span>
				</span>
			</Tooltip>
		);
	}
	return (
		<span className="inline-flex items-center gap-0.5">
			{column !== "rating" && <StatIcon stat={column} size={16} />}
			{name}
		</span>
	);
}

/**
 * The ten players face to face, as the match's face-to-face (#1080): a block per
 * role with the blue player on the left and the red on the right, and under
 * them each stat with both values side by side to compare at a glance.
 */
export function Stats({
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
	const blues = game.lines.filter((line) => line.side === "blue");
	const pairs = blues.flatMap((blue) => {
		const red = game.lines.find(
			(line) => line.side === "red" && line.role === blue.role,
		);
		return red ? [{ blue, red }] : [];
	});
	const teamHead = (side: Side) => (
		<th
			scope="colgroup"
			colSpan={3}
			className={`px-1.5 py-0.5 font-semibold ${side === "blue" ? "text-left text-side-blue" : "text-right text-side-red"}`}
		>
			<span
				className={`flex items-center gap-2 ${side === "blue" ? "" : "flex-row-reverse"}`}
			>
				<ResultCrest team={game[side]} className="h-5 w-7" />
				{teamName(options, game[side])}
			</span>
		</th>
	);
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
				className="mt-2 w-full flex-1 table-fixed whitespace-nowrap text-[clamp(13px,0.85vw,18px)] tabular-nums"
			>
				<colgroup>
					{COLUMNS.map((column) => (
						<col key={column} className={WIDTHS[column]} />
					))}
				</colgroup>
				<thead className="bg-surface text-muted">
					<tr>
						{teamHead("blue")}
						{teamHead("red")}
					</tr>
					<tr>
						{COLUMNS.map((column) => (
							<th
								key={column}
								scope="col"
								className="px-1.5 py-1 text-center font-normal"
							>
								<ColumnHeader column={column} />
							</th>
						))}
					</tr>
				</thead>
				{pairs.map(({ blue, red }) => (
					<tbody
						key={blue.role}
						aria-label={t(`draft.roles.role.${blue.role}`)}
						className="border-line border-b"
					>
						<tr>
							<PlayerCell game={game} line={blue} />
							<PlayerCell game={game} line={red} />
						</tr>
						<tr>
							<Pair
								blue={`${blue.kills}/${blue.deaths}/${blue.assists}`}
								red={`${red.kills}/${red.deaths}/${red.assists}`}
								lead={undefined}
							/>
							<Pair
								blue={grouped.format(blue.gold)}
								red={grouped.format(red.gold)}
								lead={leader(blue.gold, red.gold)}
							/>
							<Pair
								blue={grouped.format(blue.damage)}
								red={grouped.format(red.damage)}
								lead={leader(blue.damage, red.damage)}
							/>
							<Pair
								blue={grouped.format(blue.vision)}
								red={grouped.format(red.vision)}
								lead={leader(blue.vision, red.vision)}
							/>
							<Pair
								blue={t("draft.result.percent", {
									value: percent(blue.participation),
								})}
								red={t("draft.result.percent", {
									value: percent(red.participation),
								})}
								lead={leader(blue.participation, red.participation)}
							/>
							<Pair
								blue={blue.rating}
								red={red.rating}
								lead={leader(blue.rating, red.rating)}
							/>
						</tr>
					</tbody>
				))}
			</table>
		</section>
	);
}
