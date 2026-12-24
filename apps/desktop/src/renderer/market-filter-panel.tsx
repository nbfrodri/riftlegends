import { RangeSlider } from "@rift-legends/ui-kit/components/range-slider";
import {
	SearchSelect,
	type SearchSelectItem,
} from "@rift-legends/ui-kit/components/search-select";
import { useTranslation } from "react-i18next";
import { LeagueChoice, withTeamCrests } from "./database/database-filter-panel";
import {
	type Bounds,
	Choices,
	FilterChipList,
	FilterPanel,
	fromSlider,
	PresetGroup,
	RoleGroup,
	roleChips,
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
	presetsFor,
	togglePreset,
} from "./market-filters";
import { useMoney } from "./money";

// Market filter panel (#385) on the shared panel (#662), over the players of
// the content (#719).

const ALL_TEAMS = "";

const STATUSES = ["club", "free", "listed"] as const;
/** Of the value filter, in dollars; its end is a multiple of it. */
export const VALUE_STEP = 100_000;

/** An end of a range in its chip; `undefined` is open. */
type Shown = number | string | undefined;

export function MarketFilterPanel(props: {
	filters: MarketFilters;
	onChange: (filters: MarketFilters) => void;
	leagues: readonly string[];
	/** Teams of the chosen league, or every team. */
	teams: readonly SearchSelectItem[];
	/** Without any known age there is no age filter nor «Young». */
	age: Bounds | null;
	rating: Bounds;
	/** The season a career plays; without one there is no market. */
	season?: number | undefined;
	/** The dearest value, in dollars, and the seasons contracts end in. */
	worth?: number;
	ends?: readonly number[];
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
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
				presets={presetsFor({ ages: props.age !== null, season: props.season })}
				label={(preset) => t(`market.preset.${preset}`)}
				hint={(preset) => t(`market.preset.${preset}.hint`)}
				isOn={(preset) => isPresetOn(filters, preset, props.season)}
				onToggle={(preset) =>
					onChange(togglePreset(filters, preset, props.season))
				}
			/>
			{props.season !== undefined && (
				<Choices
					label={t("market.filters.status")}
					options={STATUSES.map((status) => ({
						value: status,
						label: t(`market.status.${status}`),
					}))}
					value={filters.status}
					onChange={(status) => set("status", status)}
				/>
			)}
			<RoleGroup
				roles={filters.roles}
				secondaryRoles={filters.secondaryRoles}
				onChange={(change) => onChange({ ...filters, ...change })}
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
			{props.worth !== undefined && (
				<RangeSlider
					label={t("market.column.value")}
					minLabel={t("market.filters.valueMin")}
					maxLabel={t("market.filters.valueMax")}
					min={0}
					max={props.worth}
					step={VALUE_STEP}
					format={short}
					value={toSlider(filters.value, [0, props.worth])}
					onChange={(value) =>
						set("value", fromSlider(value, [0, props.worth ?? 0]))
					}
				/>
			)}
			{props.ends && props.ends.length > 0 && (
				<Choices
					label={t("market.filters.until")}
					options={props.ends.map((year) => ({
						value: year,
						label: String(year),
					}))}
					value={filters.until}
					onChange={(year) => set("until", year)}
				/>
			)}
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
	const { money } = useMoney();
	const { filters } = props;
	const active = activeFilterKeys(filters);
	if (active.length === 0) return null;
	const moneyEnds = ({ min, max }: Range) => ({
		min: min === undefined ? min : money(min),
		max: max === undefined ? max : money(max),
	});
	const range = ({ min, max }: { min?: Shown; max?: Shown }) =>
		min !== undefined && max !== undefined
			? t("market.chip.between", { min, max })
			: min !== undefined
				? t("market.chip.from", { min })
				: t("market.chip.upTo", { max });
	const chip = (key: FilterKey) => {
		const [label, value] = {
			...roleChips(filters, t),
			status: [
				t("market.filters.status"),
				filters.status && t(`market.status.${filters.status}`),
			],
			value: [t("market.column.value"), range(moneyEnds(filters.value))],
			until: [t("market.filters.until"), filters.until],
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
