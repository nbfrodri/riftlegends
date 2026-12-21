import {
	type ContentDatabase,
	type PlayerStatLine,
	ROLES,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import {
	SearchSelect,
	type SearchSelectGroup,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { LeagueLogo } from "../assets/league-logo";
import { PlayerStatusIcon } from "../assets/status-icon";
import { AttributeRadar, type RadarPlayer } from "../attribute-radar";
import {
	type AttributeAverage,
	PlayerAttributes,
	PlayerPool,
	PlayerPortrait,
} from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import { levelColor, levelOf } from "../level-scale";
import { PlayerAge } from "../player-age";
import { CardStats } from "./card-stats";
import { compareSuggestions, roleReferences } from "./compare-suggestions";
import type { DatabasePlayer } from "./database-filters";
import { CARD_COLUMNS, STATS_COLUMNS } from "./player-stats";
import type { StatSeason } from "./stat-text";
import type { StatsSource } from "./stats-queries";

/** What the card shows beside the radar (plan 42, E7). */
export type CardView = "attributes" | "stats";

export interface OpenPlayer {
	player: DatabasePlayer;
	/** Gets the focus back when the card closes. */
	trigger: HTMLElement | null;
	/** The view to open on, and its season: the leaders open the stats. */
	view?: CardView;
	season?: StatSeason;
	line?: PlayerStatLine;
}

/** A player in the comparison search: crest, name, team and rating (#858). */
const compareItem = (other: DatabasePlayer): SearchSelectItem => ({
	value: other.id,
	label: other.handle,
	icon: other.team && (
		<TeamCrest id={other.team} name={other.teamName} className="size-4" />
	),
	detail: (
		<>
			{other.teamName}{" "}
			<span
				className={`font-semibold tabular-nums ${levelColor[levelOf(other.level)]}`}
			>
				{other.level}
			</span>
		</>
	),
});

type RoleAverage = ContentDatabase["averages"][number];

/** The comparison value of a role average; player ids never take this form. */
const averageValue = (reference: RoleAverage["reference"]) =>
	`average:${reference}`;

/** "LCK average", "Korea average", "World average" (#865). */
const averageName = (average: RoleAverage, t: Translate) => {
	const group =
		average.reference === "region" && average.group
			? t(`roleAverage.region.${average.group}` as "roleAverage.region.LCK", {
					defaultValue: average.group,
				})
			: average.group;
	return t(`roleAverage.name.${average.reference}`, { group });
};

/** A role average in the comparison list: its name and who it averages. */
const averageItem = (average: RoleAverage, t: Translate): SearchSelectItem => ({
	value: averageValue(average.reference),
	label: averageName(average, t),
	...(average.reference === "league" &&
		average.group && {
			icon: (
				<LeagueLogo
					id={average.group}
					name={average.group}
					className="size-4"
				/>
			),
		}),
	detail: t(`roleAverage.who.${average.reference}`),
});

/**
 * Who the radar can compare the player with (#858). Before typing, "no one",
 * the averages of their role (#865) and the suggested players; typing
 * searches everyone, own role first.
 */
function compareOptions(
	player: DatabasePlayer,
	players: readonly DatabasePlayer[],
	averages: readonly RoleAverage[],
	t: Translate,
): { suggestions: SearchSelectGroup[]; groups: SearchSelectGroup[] } {
	const { similar, rivals, best } = compareSuggestions(player, players);
	const roles = [player.role, ...ROLES.filter((role) => role !== player.role)];
	const others = players
		.filter((other) => other.id !== player.id)
		.sort((a, b) => a.handle.localeCompare(b.handle));
	const filled = (groups: SearchSelectGroup[]) =>
		groups.filter((group) => group.items.length > 0);
	return {
		suggestions: filled([
			{ items: [{ value: "", label: t("playerRadar.none") }] },
			{
				label: t("roleAverage.group"),
				items: averages.map((average) => averageItem(average, t)),
			},
			{ label: t("playerRadar.similar"), items: similar.map(compareItem) },
			{ label: t("playerRadar.rivals"), items: rivals.map(compareItem) },
			{ label: t("playerRadar.best"), items: best.map(compareItem) },
		]),
		groups: filled(
			roles.map((role) => ({
				label: t(`market.role.${role}`),
				items: others.filter((other) => other.role === role).map(compareItem),
			})),
		),
	};
}

function PlayerTeam({ player }: { player: DatabasePlayer }) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center gap-2 text-text">
			{player.team && (
				<TeamCrest
					id={player.team}
					name={player.teamName}
					className="size-[1.4em]"
				/>
			)}
			<span>{player.teamName || t("status.freeAgent")}</span>
		</span>
	);
}

/**
 * The player card (U5) as a modal: who the player is, then the attributes by
 * area and the champion pool, with the attribute radar beside them (#858),
 * which compares with another player or an average of the role (#865).
 * Escape or a click outside closes it. It takes
 * most of the window and its type scales with it (#544); it scrolls inside
 * only when the content does not fit.
 */
export function PlayerDialog({
	open,
	players,
	averages,
	championNames,
	stats,
	onClose,
}: {
	open: OpenPlayer;
	/** Where the stats view reads; without it the card has only attributes. */
	stats?: StatsSource | undefined;
	/** Who the radar can compare the player with. */
	players: readonly DatabasePlayer[];
	/** The averages of every role, from `content.database` (#865). */
	averages: readonly RoleAverage[];
	championNames: ReadonlyMap<string, string>;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const [compareId, setCompareId] = useState("");
	const [view, setView] = useState<CardView>(
		stats ? (open.view ?? "attributes") : "attributes",
	);
	const dialog = useRef<HTMLDialogElement>(null);
	// Only a press that starts and ends on the backdrop closes (not a drag out).
	const pressedBackdrop = useRef(false);
	const close = useRef<HTMLButtonElement>(null);
	const { player, trigger } = open;
	useEffect(() => {
		const current = dialog.current;
		current?.showModal();
		// Escape reaches the dialog from inside it.
		close.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			trigger?.focus({ preventScroll: true });
		};
	}, [trigger]);
	const level = levelOf(player.level);
	const references = useMemo(
		() => roleReferences(player, averages, players),
		[player, averages, players],
	);
	// Role averages have no stats: the stats view compares with players only.
	const options = useMemo(
		() =>
			compareOptions(player, players, view === "stats" ? [] : references, t),
		[player, players, references, view, t],
	);
	const reference = references.find(
		(average) => averageValue(average.reference) === compareId,
	);
	const average: AttributeAverage | undefined = reference && {
		name: averageName(reference, t),
		attributes: reference.attributes,
	};
	const comparedPlayer = players.find((other) => other.id === compareId);
	const compared: RadarPlayer | undefined = average
		? { handle: average.name, attributes: average.attributes }
		: comparedPlayer;
	const changeView = (next: CardView) => {
		if (next === "stats" && reference) setCompareId("");
		setView(next);
	};
	return (
		<dialog
			ref={dialog}
			aria-label={t("database.card.label", { handle: player.handle })}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onPointerDown={(event) => {
				pressedBackdrop.current = event.target === event.currentTarget;
			}}
			onClick={(event) => {
				if (pressedBackdrop.current && event.target === event.currentTarget)
					onClose();
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					onClose();
				}
			}}
			className="m-auto h-[min(84dvh,820px)] max-h-none w-[min(90vw,1360px)] max-w-none overflow-y-auto border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex min-h-full flex-col justify-between gap-[clamp(12px,2.2vh,32px)] px-[clamp(18px,2.4vw,44px)] py-[clamp(16px,3vh,36px)]">
				<header className="flex items-center gap-[clamp(16px,2vw,32px)]">
					<PlayerPortrait
						id={player.id}
						handle={player.handle}
						size="h-[clamp(112px,19vh,220px)] w-[clamp(90px,15.2vh,176px)]"
					/>
					<div className="min-w-0 flex-1">
						<h2 className="flex items-baseline gap-[0.3em] font-bold font-display text-[clamp(30px,6vh,64px)] leading-none tracking-heading">
							{player.handle}
							<CountryFlag
								country={player.nationality}
								className="h-[0.42em] w-[0.63em]"
							/>
						</h2>
						<p className="mt-[clamp(10px,2vh,20px)] flex flex-wrap items-center gap-x-[clamp(16px,2vw,32px)] gap-y-1 text-[clamp(14px,2.3vh,20px)] text-muted">
							<PlayerTeam player={player} />
							{player.league && (
								<span className="inline-flex items-center gap-2">
									<span aria-hidden="true" className="inline-flex">
										<LeagueLogo
											id={player.league}
											name={player.league}
											className="size-[1.25em]"
										/>
									</span>
									{player.league}
								</span>
							)}
							<span className="inline-flex items-center gap-2">
								<GameRoleIcon role={player.role} size={20} />
								{t(`market.role.${player.role}`)}
							</span>
							<PlayerAge birthDate={player.birthDate} withUnit />
							{player.team && (
								<span className="inline-flex items-center gap-2">
									{player.sub && (
										<PlayerStatusIcon
											status="substitute"
											role={player.role}
											size={20}
										/>
									)}
									{t(
										player.sub
											? "database.status.sub"
											: "database.status.starter",
									)}
								</span>
							)}
						</p>
					</div>
					<p className="self-center text-center">
						<span className="block text-[clamp(13px,2vh,17px)] text-muted">
							{t("market.column.rating")}
						</span>
						<span
							className={`block font-bold font-display text-[clamp(44px,9vh,96px)] leading-none tabular-nums ${levelColor[level]}`}
						>
							{player.level}
						</span>
						<span className="sr-only"> {t(`draft.board.level.${level}`)}</span>
					</p>
					<button
						ref={close}
						type="button"
						aria-label={t("database.card.close")}
						onClick={onClose}
						className="press grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-control text-muted hover:bg-surface hover:text-action"
					>
						<X size={20} aria-hidden />
					</button>
				</header>
				{/* "Compare with" has a row of its own, above the stats and over the radar's column (#1076). */}
				<div
					className={`-mb-[clamp(4px,1vh,16px)] ${view === "stats" ? STATS_COLUMNS : CARD_COLUMNS}`}
				>
					{stats && (
						<SegmentedControl
							label={t("database.card.view")}
							value={view}
							onChange={changeView}
							options={[
								{ value: "attributes", label: t("database.card.attributes") },
								{ value: "stats", label: t("database.card.stats") },
							]}
							className="self-center text-[clamp(13px,2vh,17px)]"
						/>
					)}
					<div className="col-start-2 flex items-center gap-2 text-[clamp(13px,2vh,17px)]">
						<span aria-hidden="true" className="shrink-0 text-muted">
							{t("playerRadar.compare")}
						</span>
						<SearchSelect
							label={t("playerRadar.compare")}
							searchLabel={t("playerRadar.search")}
							empty={t("database.filters.noMatch")}
							groups={options.groups}
							suggestions={options.suggestions}
							value={compareId}
							onChange={setCompareId}
							className="min-w-0 flex-1"
						/>
					</div>
				</div>
				{stats && view === "stats" ? (
					<CardStats
						source={stats}
						player={player}
						compare={comparedPlayer}
						initialSeason={open.season}
						initialLine={open.line}
					/>
				) : (
					<div className={`flex-1 ${CARD_COLUMNS}`}>
						<div className="flex flex-col justify-between gap-[clamp(12px,2.2vh,32px)]">
							<PlayerAttributes
								attributes={player.attributes}
								role={player.role}
								estimated={player.estimated}
								size="dialog"
								average={average}
							/>
							<PlayerPool
								pool={player.pool}
								names={championNames}
								size="dialog"
							/>
						</div>
						{/* The radar takes the height of the attributes and pool beside it,
					    never more, so the card still fits without scrolling (#858). */}
						<div className="relative min-h-[clamp(220px,36vh,420px)]">
							<div className="absolute inset-0">
								<AttributeRadar
									players={compared ? [player, compared] : [player]}
								/>
							</div>
						</div>
					</div>
				)}
			</div>
		</dialog>
	);
}
