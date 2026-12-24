import {
	type ContentDatabase,
	type PlayerStatLine,
	ROLES,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type {
	SearchSelectGroup,
	SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";

import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { PlayerStatusIcon } from "../assets/status-icon";
import { AttributeRadar, type RadarPlayer } from "../attribute-radar";
import {
	type AttributeAverage,
	PlayerAttributes,
	PlayerPool,
} from "../draft/board/player-card";

import { CardStats } from "./card-stats";
import { compareSuggestions, roleReferences } from "./compare-suggestions";
import type { DatabasePlayer } from "./database-filters";
import { compareItem, PersonDialog } from "./person-dialog";
import { PlayerHonours, PlayerPopularity } from "./player-honours";
import { PlayerPositions } from "./player-positions";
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
	const { player, trigger } = open;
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
		<PersonDialog
			player={player}
			trigger={trigger}
			label={t("database.card.label", { handle: player.handle })}
			closeLabel={t("database.card.close")}
			searchLabel={t("playerRadar.search")}
			onClose={onClose}
			rows={
				<>
					<PlayerPositions positions={player.positions} />
					{stats?.career && (
						<PlayerHonours sessionId={stats.sessionId} player={player.id} />
					)}
				</>
			}
			details={
				<>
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
								player.sub ? "database.status.sub" : "database.status.starter",
							)}
						</span>
					)}
					{stats?.career && (
						<PlayerPopularity sessionId={stats.sessionId} player={player.id} />
					)}
				</>
			}
			controls={
				stats && (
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
				)
			}
			options={options}
			compareId={compareId}
			setCompareId={setCompareId}
			stats={
				stats && view === "stats" ? (
					<CardStats
						source={stats}
						player={player}
						compare={comparedPlayer}
						initialSeason={open.season}
						initialLine={open.line}
					/>
				) : null
			}
			radar={
				<AttributeRadar players={compared ? [player, compared] : [player]} />
			}
		>
			<PlayerAttributes
				attributes={player.attributes}
				role={player.role}
				estimated={player.estimated}
				size="dialog"
				average={average}
			/>
			<PlayerPool pool={player.pool} names={championNames} size="dialog" />
		</PersonDialog>
	);
}
