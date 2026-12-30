import {
	type ContentDatabase,
	type PlayerAttribute,
	type PlayerStatLine,
	ROLES,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import type {
	SearchSelectGroup,
	SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import {
	type ComponentProps,
	type ReactNode,
	type RefObject,
	useMemo,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { useCareerSession } from "../careers/career-session";
import { PlayerHistory } from "../careers/history/player-history";
import type { CardPerson } from "../careers/history/use-content-cards";
import { useCareerClub } from "../competition/active-season";
import { useSeriesOptions } from "../draft/session";
import { PlayerValue } from "../market/value-in-card";
import { type Cohort, playerGroups } from "./card/card-groups";
import { Champions } from "./card/champions";
import { ATTRIBUTE_FLOOR, type Chart, StatsChart } from "./card/chart";
import { PlayerContract } from "./card/contract/contract-view";
import { Honours } from "./card/honours";
import {
	compareItem,
	ownItem,
	PersonCard,
	type PersonView,
} from "./card/person-card";
import { Popularity, PopularityAndHonours } from "./card/popularity";
import type { StatChoice } from "./card/use-card-stats";
import { VersusRow } from "./card/versus";
import { compareSuggestions, roleReferences } from "./compare-suggestions";
import type { DatabasePlayer } from "./database-filters";
import { type OwnPlayer, ownPlayers } from "./own-club";
import { StaffDialog } from "./staff-dialog";
import type { StatSeason } from "./stat-text";
import type { StatsSource } from "./stats-queries";

export interface OpenPlayer {
	player: DatabasePlayer;
	/** Gets the focus back when the card closes. */
	trigger: HTMLElement | null;
	/** Gets it when the trigger is gone, as an alert once it is answered. */
	fallback?: RefObject<HTMLElement | null>;
	/** The offer to start on, when there are several for him (#1620). */
	offer?: string | undefined;
	/** The view to open on, and its season: the leaders open the stats. */
	view?: PersonView;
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

/** The user's players in the position of `player`; none outside a career. */
export function useOwnPlayers(
	player: DatabasePlayer | undefined,
	players: readonly DatabasePlayer[],
): readonly OwnPlayer[] {
	const club = useCareerClub();
	const { teams } = useSeriesOptions();
	return useMemo(() => {
		const team = teams.find(({ id }) => id === club);
		return player && team
			? ownPlayers(player, players, { id: team.id, lineup: team.players })
			: [];
	}, [player, players, club, teams]);
}

/**
 * Who the card can compare the player with (#858). Before typing, "no one",
 * the user's `own` in the position (#2252), the averages of their role (#865)
 * and the suggested players; typing searches everyone, own role first.
 */
export function compareOptions(
	player: DatabasePlayer,
	players: readonly DatabasePlayer[],
	averages: readonly RoleAverage[],
	own: readonly OwnPlayer[],
	t: Translate,
): { suggestions: SearchSelectGroup[]; groups: SearchSelectGroup[] } {
	const shown = new Set(own.map((mine) => mine.player.id));
	const { similar, rivals, best } = compareSuggestions(
		player,
		players.filter(({ id }) => !shown.has(id)),
	);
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
				label: t("playerRadar.own"),
				items: own.map(({ player: person, starts }) =>
					ownItem(
						{ kind: "player", person },
						t(`database.status.${starts ? "starter" : "sub"}`),
					),
				),
			},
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

/** Those of the role the card measures the player against (#865). */
function cohortOf(
	player: DatabasePlayer,
	reference: RoleAverage | undefined,
	players: readonly DatabasePlayer[],
	t: Translate,
): Cohort<PlayerAttribute> {
	const who = t(`market.role.${player.role}`);
	const scope = reference?.reference;
	return {
		who,
		label: !reference
			? ""
			: scope === "league"
				? t("card.mean.league", { who, league: reference.group })
				: averageName(reference, t),
		mean: reference?.attributes,
		people: players.filter(
			(other) =>
				other.role === player.role &&
				(scope !== "league" || other.league === player.league) &&
				(scope !== "region" || other.region === player.region),
		),
	};
}

/**
 * The card of a player (U5, #2002), as a modal. Whoever is chosen in his life
 * takes his place, and closing gives the focus back to who opened the first.
 */
export function PlayerDialog(
	props: Omit<ComponentProps<typeof PlayerCard>, "onPerson">,
) {
	const { open, onClose } = props;
	const { trigger, fallback } = open;
	const [next, setNext] = useState<CardPerson>();
	if (next?.kind === "staff")
		return (
			<StaffDialog
				{...next}
				trigger={trigger}
				fallback={fallback}
				onClose={onClose}
			/>
		);
	const shown = next
		? { player: next.player, trigger, ...(fallback && { fallback }) }
		: open;
	return (
		<PlayerCard
			{...props}
			key={shown.player.id}
			open={shown}
			onPerson={setNext}
		/>
	);
}

function PlayerCard({
	open,
	players,
	averages,
	championNames,
	stats,
	onCompare,
	onPerson,
	onClose,
}: {
	open: OpenPlayer;
	/** Where the stats view reads; without it the card has only attributes. */
	stats?: StatsSource | undefined;
	onCompare?: (id: string, choice: StatChoice) => void;
	/** Who the player can be compared with. */
	players: readonly DatabasePlayer[];
	/** The averages of every role, from `content.database` (#865). */
	averages: readonly RoleAverage[];
	championNames: ReadonlyMap<string, string>;
	/** Shows the card of someone else in place of this one. */
	onPerson: (person: CardPerson) => void;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation();
	const career = useCareerSession();
	const { player, trigger } = open;
	const [compareId, setCompareId] = useState("");
	const [view, setView] = useState<PersonView>(
		stats ? (open.view ?? "profile") : "profile",
	);
	const [choice, setChoice] = useState<StatChoice>({
		season: open.season,
		line: open.line,
	});
	const references = useMemo(
		() => roleReferences(player, averages, players),
		[player, averages, players],
	);
	// Role averages have no stats: the stats view compares with players only.
	const own = useOwnPlayers(player, players);
	const options = useMemo(
		() =>
			compareOptions(
				player,
				players,
				view === "stats" ? [] : references,
				own,
				t,
			),
		[player, players, references, own, view, t],
	);
	const average = references.find(
		({ reference }) => averageValue(reference) === compareId,
	);
	const rival = players.find((other) => other.id === compareId);
	const compared = average
		? { name: averageName(average, t) }
		: rival && {
				name: rival.handle,
				subject: { kind: "player", person: rival } as const,
			};
	const against = compared?.name;
	const attributes = useMemo((): Chart => {
		const [reference] = references;
		const cohort = cohortOf(player, reference, players, t);
		const handles = [player.handle, ...(against ? [against] : [])];
		return {
			kind: "attributes",
			floor: ATTRIBUTE_FLOOR,
			groups: playerGroups(player, average ?? rival, cohort, t),
			label: t("database.card.attributes"),
			reading: t("playerRadar.label", {
				handles: new Intl.ListFormat(i18n.language).format(handles),
			}),
			against: reference && cohort.label,
		};
	}, [player, references, players, average, rival, against, t, i18n.language]);
	const row = (
		label: string,
		of: (who: DatabasePlayer) => ReactNode,
	): ReactNode => (
		<VersusRow label={label} own={of(player)} other={rival && of(rival)} />
	);
	return (
		<PersonCard
			subject={{ kind: "player", person: player }}
			compared={compared}
			label={t("database.card.label", { handle: player.handle })}
			closeLabel={t("database.card.close")}
			searchLabel={t("playerRadar.search")}
			trigger={trigger}
			fallback={open.fallback}
			onClose={onClose}
			options={options}
			compareId={compareId}
			onCompare={setCompareId}
			views={[
				"profile",
				"attributes",
				...(stats ? (["stats", "career"] as const) : []),
				...(career ? (["contract"] as const) : []),
			]}
			career={
				stats && (
					<PlayerHistory
						sessionId={stats.sessionId}
						player={player.id}
						onPerson={onPerson}
						onLeave={onClose}
					/>
				)
			}
			contract={
				career && (
					<PlayerContract
						player={player}
						players={players}
						first={open.offer}
					/>
				)
			}
			view={view}
			onView={setView}
			attributes={attributes}
			{...(stats && {
				stats: (draw: (chart: Chart) => ReactNode) => (
					<StatsChart
						source={stats}
						player={player}
						rival={rival}
						choice={choice}
						onChoose={setChoice}
						onCompare={onCompare}
					>
						{draw}
					</StatsChart>
				),
			})}
			worth={
				career && (
					<>
						<PlayerValue player={player} players={players} />
						<PopularityAndHonours
							sessionId={career.session}
							player={player.id}
						/>
					</>
				)
			}
			below={<Champions player={player} names={championNames} />}
			rows={
				<>
					{career && (
						<>
							{row(t("market.column.value"), (who) => (
								<PlayerValue player={who} players={players} plain />
							))}
							{row(t("player.popularity.title"), (who) => (
								<Popularity sessionId={career.session} player={who.id} />
							))}
							{row(t("player.honours.title"), (who) => (
								<Honours sessionId={career.session} player={who.id} />
							))}
						</>
					)}
					{row(t("draft.board.pool.title"), (who) => (
						<Champions player={who} names={championNames} few />
					))}
				</>
			}
		/>
	);
}
