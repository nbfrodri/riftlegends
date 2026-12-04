import { RangeSlider } from "@rift-legends/ui-kit/components/range-slider";
import {
	SearchSelect,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { useTranslation } from "react-i18next";
import { LeagueChoice, withTeamCrests } from "./database/database-filter-panel";
import {
	type Bounds,
	FilterChipList,
	FilterPanel,
	fromSlider,
	PresetGroup,
	RoleGroup,
	Section,
	toSlider,
} from "./filter-panel";
import type { Range } from "./filters";
import {
	activeFilterKeys,
	clearFilter,
	EMPTY_FILTERS,
	type FilterKey,
	isPresetOn,
	type MarketFilters,
	PRESETS,
	togglePreset,
} from "./market-filters";

// Market filter panel (#385) on the shared panel (#662), over the players of
// the content (#719).

const ALL_TEAMS = "";

export function MarketFilterPanel(props: {
	filters: MarketFilters;
	onChange: (filters: MarketFilters) => void;
	leagues: readonly string[];
	/** Teams of the chosen league, or every team. */
	teams: readonly SearchSelectItem[];
	/** Without any known age there is no age filter nor «Young». */
	age: Bounds | null;
	rating: Bounds;
}) {
	const { t } = useTranslation();
	const { filters, onChange } = props;
	const set = <K extends FilterKey>(key: K, value: MarketFilters[K]) =>
		onChange({ ...filters, [key]: value });
	const slider = (
		key: "age" | "rating",
		bounds: Bounds,
		labels: [string, string, string],
	) => (
		<RangeSlider
			label={labels[0]}
			minLabel={labels[1]}
			maxLabel={labels[2]}
			min={bounds[0]}
			max={bounds[1]}
			value={toSlider(filters[key], bounds)}
			onChange={(value) => set(key, fromSlider(value, bounds))}
		/>
	);

	return (
		<FilterPanel
			clearDisabled={activeFilterKeys(filters).length === 0}
			onClear={() => onChange(EMPTY_FILTERS)}
		>
			<PresetGroup
				presets={props.age ? PRESETS : PRESETS.filter((p) => p !== "young")}
				label={(preset) => t(`market.preset.${preset}`)}
				hint={(preset) => t(`market.preset.${preset}.hint`)}
				isOn={(preset) => isPresetOn(filters, preset)}
				onToggle={(preset) => onChange(togglePreset(filters, preset))}
			/>
			<RoleGroup
				roles={filters.roles}
				onChange={(roles) => set("roles", roles)}
			/>
			{props.age &&
				slider("age", props.age, [
					t("market.filters.age"),
					t("market.filters.ageMin"),
					t("market.filters.ageMax"),
				])}
			{slider("rating", props.rating, [
				t("market.filters.rating"),
				t("market.filters.ratingMin"),
				t("market.filters.ratingMax"),
			])}
			<LeagueChoice
				leagues={props.leagues}
				value={filters.league}
				// A team of another league would leave the list empty.
				onChange={(league) => onChange({ ...filters, league, team: null })}
			/>
			<Section label={t("market.column.team")}>
				<SearchSelect
					label={t("market.column.team")}
					searchLabel={t("market.filters.teamSearch")}
					empty={t("market.filters.teamEmpty")}
					groups={[
						{
							items: [
								{ value: ALL_TEAMS, label: t("market.filters.anyTeam") },
								...withTeamCrests(props.teams),
							],
						},
					]}
					value={filters.team ?? ALL_TEAMS}
					// Framed, not filled: the team logos keep their colours (#1018).
					selection="outline"
					onChange={(team) => set("team", team === ALL_TEAMS ? null : team)}
					className="w-full"
				/>
			</Section>
		</FilterPanel>
	);
}

/** The active filters as chips over the table; each one removes itself. */
export function ActiveFilterChips(props: {
	filters: MarketFilters;
	onChange: (filters: MarketFilters) => void;
	teamName: (id: string) => string;
}) {
	const { t } = useTranslation();
	const { filters } = props;
	const active = activeFilterKeys(filters);
	if (active.length === 0) return null;
	const range = ({ min, max }: Range) =>
		min !== undefined && max !== undefined
			? t("market.chip.between", { min, max })
			: min !== undefined
				? t("market.chip.from", { min })
				: t("market.chip.upTo", { max });
	const chip = (key: FilterKey) => {
		const [label, value] = {
			roles: [
				t("market.column.role"),
				filters.roles.map((role) => t(`market.role.${role}`)).join(", "),
			],
			age: [t("market.filters.age"), range(filters.age)],
			rating: [t("market.filters.rating"), range(filters.rating)],
			league: [t("database.column.league"), filters.league],
			team: [t("market.column.team"), props.teamName(filters.team ?? "")],
		}[key];
		return t("market.chip", { label, value });
	};
	return (
		<FilterChipList
			chips={active.map((key) => ({ key, text: chip(key) }))}
			onRemove={(key) => props.onChange(clearFilter(filters, key))}
		/>
	);
}
