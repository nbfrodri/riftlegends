import { RangeSlider } from "@rift-legends/ui-kit/components/range-slider";
import { SearchSelect } from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useTranslation } from "react-i18next";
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
	type PresetContext,
	togglePreset,
} from "./market-filters";

// Market filter panel (#385) on the shared panel (#662).

const ALL_TEAMS = "";

export function MarketFilterPanel(props: {
	filters: MarketFilters;
	onChange: (filters: MarketFilters) => void;
	teams: readonly string[];
	age: Bounds;
	rating: Bounds;
	salary: Bounds;
	presets: PresetContext;
	formatSalary: (value: number) => string;
}) {
	const { t } = useTranslation();
	const { filters, onChange } = props;
	const set = <K extends FilterKey>(key: K, value: MarketFilters[K]) =>
		onChange({ ...filters, [key]: value });
	const slider = (
		key: "age" | "rating" | "salary",
		bounds: Bounds,
		labels: [string, string, string],
		extra?: { step: number; format: (value: number) => string },
	) => (
		<RangeSlider
			label={labels[0]}
			minLabel={labels[1]}
			maxLabel={labels[2]}
			min={bounds[0]}
			max={bounds[1]}
			step={extra?.step}
			format={extra?.format}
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
				presets={PRESETS}
				label={(preset) => t(`market.preset.${preset}`)}
				hint={(preset) => t(`market.preset.${preset}.hint`)}
				isOn={(preset) => isPresetOn(filters, preset, props.presets)}
				onToggle={(preset) =>
					onChange(togglePreset(filters, preset, props.presets))
				}
			/>
			<RoleGroup
				roles={filters.roles}
				onChange={(roles) => set("roles", roles)}
			/>
			{slider("age", props.age, [
				t("market.filters.age"),
				t("market.filters.ageMin"),
				t("market.filters.ageMax"),
			])}
			{slider("rating", props.rating, [
				t("market.filters.rating"),
				t("market.filters.ratingMin"),
				t("market.filters.ratingMax"),
			])}
			<Section label={t("market.filters.form")}>
				<SegmentedControl
					label={t("market.filters.form")}
					options={[
						{ value: "up", label: t("market.filters.formUp") },
						{ value: ANY, label: t("market.filters.any") },
					]}
					value={filters.form ?? ANY}
					className={segmentFill}
					onChange={(value) => set("form", value === ANY ? null : "up")}
				/>
			</Section>
			<Section label={t("market.column.team")}>
				<SearchSelect
					label={t("market.column.team")}
					searchLabel={t("market.filters.teamSearch")}
					empty={t("market.filters.teamEmpty")}
					groups={[
						{
							items: [
								{ value: ALL_TEAMS, label: t("market.filters.anyTeam") },
								...props.teams.map((team) => ({ value: team, label: team })),
							],
						},
					]}
					value={filters.team ?? ALL_TEAMS}
					onChange={(team) => set("team", team === ALL_TEAMS ? null : team)}
					className="w-full"
				/>
			</Section>
			<Section label={t("market.filters.contract")}>
				<SegmentedControl
					label={t("market.filters.contract")}
					options={[
						{ value: "thisYear", label: t("market.contract.thisYear") },
						{ value: "nextYear", label: t("market.contract.nextYear") },
						{ value: ANY, label: t("market.filters.any") },
					]}
					value={filters.contract ?? ANY}
					className={segmentFill}
					onChange={(value) => set("contract", value === ANY ? null : value)}
				/>
			</Section>
			{slider(
				"salary",
				props.salary,
				[
					t("market.filters.salary"),
					t("market.filters.salaryMin"),
					t("market.filters.salaryMax"),
				],
				{ step: 100, format: props.formatSalary },
			)}
		</FilterPanel>
	);
}

/** The active filters as chips over the table; each one removes itself. */
export function ActiveFilterChips(props: {
	filters: MarketFilters;
	onChange: (filters: MarketFilters) => void;
	formatSalary: (value: number) => string;
}) {
	const { t } = useTranslation();
	const { filters } = props;
	const active = activeFilterKeys(filters);
	if (active.length === 0) return null;
	const range = (
		{ min, max }: Range,
		format: (n: number) => string = String,
	) =>
		min !== undefined && max !== undefined
			? t("market.chip.between", { min: format(min), max: format(max) })
			: min !== undefined
				? t("market.chip.from", { min: format(min) })
				: t("market.chip.upTo", { max: format(max ?? 0) });
	const chip = (key: FilterKey) => {
		const [label, value] = {
			roles: [
				t("market.column.role"),
				filters.roles.map((role) => t(`market.role.${role}`)).join(", "),
			],
			age: [t("market.filters.age"), range(filters.age)],
			rating: [t("market.filters.rating"), range(filters.rating)],
			form: [t("market.filters.form"), t("market.form.up")],
			team: [t("market.column.team"), filters.team],
			contract: [
				t("market.filters.contract"),
				filters.contract && t(`market.contract.${filters.contract}`),
			],
			salary: [
				t("market.filters.salary"),
				range(filters.salary, props.formatSalary),
			],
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
