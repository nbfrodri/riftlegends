import { RangeSlider } from "@rift-legends/ui-kit/components/range-slider";
import {
	SearchSelect,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { CountryFlag } from "../draft/country-flag";
import { TeamCrest } from "../draft/team-crest";
import {
	ANY,
	type Bounds,
	FilterChipList,
	FilterPanel,
	fromSlider,
	PresetGroup,
	RoleGroup,
	Section,
	segmentFill,
	toSlider,
} from "../filter-panel";
import type { Range } from "../filters";
import {
	activeDatabaseFilters,
	DATABASE_PRESETS,
	type DatabaseFilterKey,
	type DatabaseFilters,
	EMPTY_DATABASE_FILTERS,
	isDatabasePresetOn,
	toggleDatabasePreset,
} from "./database-filters";

// The shared filter panel (#385, #662) over the database players (#443).

const ALL = "";

export type FilterOptions = {
	leagues: readonly string[];
	/** Teams of the chosen league, or every team. */
	teams: readonly SearchSelectItem[];
	nationalities: readonly SearchSelectItem[];
	rating: Bounds;
};

function Choice(props: {
	label: string;
	searchLabel: string;
	anyLabel: string;
	items: readonly SearchSelectItem[];
	value: string | null;
	onChange: (value: string | null) => void;
	selection?: "fill" | "outline";
}) {
	const { t } = useTranslation();
	return (
		<Section label={props.label}>
			<SearchSelect
				label={props.label}
				searchLabel={props.searchLabel}
				empty={t("database.filters.noMatch")}
				groups={[
					{ items: [{ value: ALL, label: props.anyLabel }, ...props.items] },
				]}
				value={props.value ?? ALL}
				selection={props.selection}
				onChange={(value) => props.onChange(value === ALL ? null : value)}
				className="w-full"
			/>
		</Section>
	);
}

/**
 * Team options with each team's logo, or its crest without one (#1018).
 * Decorative: the option's name is its text.
 */
export const withTeamCrests = (teams: readonly SearchSelectItem[]) =>
	teams.map((team) => ({
		...team,
		icon: <TeamCrest id={team.value} name={team.label} className="size-4" />,
	}));

/** The league filter of the database and the market (#1008, #1018). */
export function LeagueChoice(props: {
	leagues: readonly string[];
	value: string | null;
	onChange: (league: string | null) => void;
}) {
	const { t } = useTranslation();
	return (
		<Choice
			label={t("database.column.league")}
			searchLabel={t("database.filters.leagueSearch")}
			anyLabel={t("database.filters.anyLeague")}
			items={props.leagues.map((league) => ({
				value: league,
				label: league,
				icon: <LeagueLogo id={league} name={league} />,
			}))}
			value={props.value}
			// Framed, not filled: the league logos keep their colours (#1008).
			selection="outline"
			onChange={props.onChange}
		/>
	);
}

export function DatabaseFilterPanel(props: {
	filters: DatabaseFilters;
	onChange: (filters: DatabaseFilters) => void;
	options: FilterOptions;
}) {
	const { t } = useTranslation();
	const { filters, onChange, options } = props;
	const set = <K extends DatabaseFilterKey>(
		key: K,
		value: DatabaseFilters[K],
	) => onChange({ ...filters, [key]: value });
	return (
		<FilterPanel
			clearDisabled={activeDatabaseFilters(filters).length === 0}
			onClear={() => onChange(EMPTY_DATABASE_FILTERS)}
		>
			<PresetGroup
				presets={DATABASE_PRESETS}
				label={(preset) => t(`database.preset.${preset}`)}
				hint={(preset) => t(`database.preset.${preset}.hint`)}
				isOn={(preset) => isDatabasePresetOn(filters, preset)}
				onToggle={(preset) => onChange(toggleDatabasePreset(filters, preset))}
			/>
			<RoleGroup
				roles={filters.roles}
				onChange={(roles) => set("roles", roles)}
			/>
			<RangeSlider
				label={t("market.filters.rating")}
				minLabel={t("market.filters.ratingMin")}
				maxLabel={t("market.filters.ratingMax")}
				min={options.rating[0]}
				max={options.rating[1]}
				value={toSlider(filters.rating, options.rating)}
				onChange={(value) => set("rating", fromSlider(value, options.rating))}
			/>
			<Section label={t("database.filters.status")}>
				<SegmentedControl
					label={t("database.filters.status")}
					options={[
						{ value: "starter", label: t("database.status.starter") },
						{ value: "sub", label: t("database.status.sub") },
						{ value: ANY, label: t("market.filters.any") },
					]}
					value={filters.status ?? ANY}
					className={segmentFill}
					onChange={(value) => set("status", value === ANY ? null : value)}
				/>
			</Section>
			<LeagueChoice
				leagues={options.leagues}
				value={filters.league}
				// A team of another league would leave the list empty.
				onChange={(league) => onChange({ ...filters, league, team: null })}
			/>
			<Choice
				label={t("market.column.team")}
				searchLabel={t("market.filters.teamSearch")}
				anyLabel={t("market.filters.anyTeam")}
				items={withTeamCrests(options.teams)}
				value={filters.team}
				selection="outline"
				onChange={(team) => set("team", team)}
			/>
			<Choice
				label={t("database.column.nationality")}
				searchLabel={t("database.filters.nationalitySearch")}
				anyLabel={t("database.filters.anyNationality")}
				items={options.nationalities.map((item) => ({
					...item,
					icon: <CountryFlag country={item.value} decorative />,
				}))}
				value={filters.nationality}
				// Framed, not filled: the flags keep their colours (#1041).
				selection="outline"
				onChange={(nationality) => set("nationality", nationality)}
			/>
		</FilterPanel>
	);
}

/** The database filters in use as chips over the table. */
export function DatabaseFilterChips(props: {
	filters: DatabaseFilters;
	onChange: (filters: DatabaseFilters) => void;
	labelOf: {
		team: (id: string) => string;
		nationality: (code: string) => string;
	};
}) {
	const { t } = useTranslation();
	const { filters } = props;
	const range = ({ min, max }: Range) =>
		min !== undefined && max !== undefined
			? t("market.chip.between", { min, max })
			: min !== undefined
				? t("market.chip.from", { min })
				: t("market.chip.upTo", { max });
	const text = (key: DatabaseFilterKey) => {
		const [label, value] = {
			roles: [
				t("market.column.role"),
				filters.roles.map((role) => t(`market.role.${role}`)).join(", "),
			],
			rating: [t("market.filters.rating"), range(filters.rating)],
			league: [t("database.column.league"), filters.league],
			team: [t("market.column.team"), props.labelOf.team(filters.team ?? "")],
			nationality: [
				t("database.column.nationality"),
				props.labelOf.nationality(filters.nationality ?? ""),
			],
			status: [
				t("database.filters.status"),
				filters.status && t(`database.status.${filters.status}`),
			],
		}[key];
		return t("market.chip", { label, value });
	};
	return (
		<FilterChipList
			chips={activeDatabaseFilters(filters).map((key) => ({
				key,
				text: text(key),
			}))}
			onRemove={(key) =>
				props.onChange({ ...filters, [key]: EMPTY_DATABASE_FILTERS[key] })
			}
		/>
	);
}
