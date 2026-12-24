import { ROLES, type Role } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { RoleToggle } from "./champion-filters";
import { type Range, type RoleFilter, SECONDARY_MASTERY } from "./filters";

// The side panel of the Market (#385) and the Database (#443), shared since
// #662: presets on top, one section per filter and "clear" at the bottom. The
// chips of the active filters live over the table.

export type Bounds = readonly [number, number];

/** The value of a segmented control that means "no filter". */
export const ANY = "any";

/** Slider value from a range; a thumb at its bound leaves that end open. */
export const toSlider = (range: Range, [low, high]: Bounds) =>
	[range.min ?? low, range.max ?? high] as const;
export const fromSlider = (
	[a, b]: [number, number],
	[low, high]: Bounds,
): Range => ({
	...(a > low && { min: a }),
	...(b < high && { max: b }),
});

/** A visible heading over a control that carries the same name itself. */
export function Section(props: { label: string; children: ReactNode }) {
	return (
		<div className="flex flex-col gap-1.5">
			<span aria-hidden className="text-muted">
				{props.label}
			</span>
			{props.children}
		</div>
	);
}

/** Segments share the panel width and keep each label on one line. */
export const segmentFill =
	"w-full [&>label]:flex-1 [&_span]:whitespace-nowrap [&_span]:px-1.5";

const toggleClass =
	"press cursor-pointer rounded-control border border-line bg-surface px-2 py-[3px] text-[13px] text-text hover:border-muted focus-visible:outline-2 focus-visible:outline-action aria-pressed:border-action aria-pressed:bg-action/15 aria-pressed:font-semibold";

/** The panel around the sections, with "Clear filters" at the bottom. */
export function FilterPanel(props: {
	clearDisabled: boolean;
	onClear: () => void;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const headingId = useId();
	return (
		<aside
			aria-labelledby={headingId}
			className="flex w-[264px] shrink-0 flex-col gap-[clamp(7px,calc(2.2vh-9px),12px)] scroll-edge bg-panel py-3 pr-1.5 pl-3.5 text-table"
		>
			<h2
				id={headingId}
				className="font-bold font-display text-[17px] tracking-heading"
			>
				{t("market.filters.label")}
			</h2>
			{props.children}
			<Button
				variant="ghost"
				disabled={props.clearDisabled}
				onClick={props.onClear}
				className="mt-auto border border-line"
			>
				{t("market.filters.clear")}
			</Button>
		</aside>
	);
}

/** Presets that combine: one click sets their filters, another removes them. */
export function PresetGroup<Preset extends string>(props: {
	presets: readonly Preset[];
	label: (preset: Preset) => string;
	hint: (preset: Preset) => string;
	isOn: (preset: Preset) => boolean;
	onToggle: (preset: Preset) => void;
}) {
	const { t } = useTranslation();
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset adds its own border and padding rules.
		<div
			role="group"
			aria-label={t("market.presets.label")}
			className="flex flex-wrap gap-1.5"
		>
			{props.presets.map((preset) => (
				<Tooltip key={preset} content={props.hint(preset)}>
					<button
						type="button"
						aria-pressed={props.isOn(preset)}
						onClick={() => props.onToggle(preset)}
						className={toggleClass}
					>
						{props.label(preset)}
					</button>
				</Tooltip>
			))}
		</div>
	);
}

/** One of a few options at most; choosing it again takes the filter off. */
export function Choices<Value extends string | number>(props: {
	label: string;
	options: readonly { value: Value; label: string }[];
	value: Value | null;
	onChange: (value: Value | null) => void;
}) {
	return (
		<Section label={props.label}>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset adds its own border and padding rules. */}
			<div
				role="group"
				aria-label={props.label}
				className="flex flex-wrap gap-1.5"
			>
				{props.options.map(({ value, label }) => (
					<button
						key={value}
						type="button"
						aria-pressed={value === props.value}
						onClick={() => props.onChange(value === props.value ? null : value)}
						className={toggleClass}
					>
						{label}
					</button>
				))}
			</div>
		</Section>
	);
}

/**
 * One toggle per role; none chosen means every role. Under them, the option
 * that adds who masters a chosen role as a secondary position (plan 50, U3).
 */
export function RoleGroup({
	roles,
	secondaryRoles,
	onChange,
}: RoleFilter & { onChange: (change: Partial<RoleFilter>) => void }) {
	const { t } = useTranslation();
	const toggle = (role: Role) =>
		onChange({
			roles: roles.includes(role)
				? roles.filter((value) => value !== role)
				: [...roles, role],
		});
	const unusable = roles.length === 0;
	return (
		<Section label={t("market.column.role")}>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset adds its own border and padding rules. */}
			<div
				role="group"
				aria-label={t("market.column.role")}
				className="flex gap-1"
			>
				{ROLES.map((role) => (
					<RoleToggle
						key={role}
						role={role}
						label={t(`market.role.${role}`)}
						pressed={roles.includes(role)}
						onClick={() => toggle(role)}
					/>
				))}
			</div>
			<Tooltip
				content={
					unusable
						? t("market.filters.secondaryRoles.choose")
						: t("market.filters.secondaryRoles.hint", {
								mastery: SECONDARY_MASTERY,
							})
				}
			>
				{/* Not `disabled`: it must be reachable to say what it needs. */}
				<button
					type="button"
					aria-pressed={secondaryRoles}
					aria-disabled={unusable || undefined}
					onClick={() =>
						unusable || onChange({ secondaryRoles: !secondaryRoles })
					}
					className={`${toggleClass} cursor-pointer self-start aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:border-line`}
				>
					{t("market.filters.secondaryRoles")}
				</button>
			</Tooltip>
		</Section>
	);
}

/** Label and value of the chips of the role filter. */
export const roleChips = ({ roles }: RoleFilter, t: Translate) => ({
	roles: [
		t("market.column.role"),
		roles.map((role) => t(`market.role.${role}`)).join(", "),
	],
	secondaryRoles: [
		t("market.chip.secondaryRoles"),
		t("market.chip.mastery", { mastery: SECONDARY_MASTERY }),
	],
});

/** Chips of the filters in use; each one removes itself. */
export function FilterChipList<Key extends string>(props: {
	chips: readonly { key: Key; text: string }[];
	onRemove: (key: Key) => void;
}) {
	const { t } = useTranslation();
	if (props.chips.length === 0) return null;
	return (
		<ul
			aria-label={t("market.filters.active")}
			className="m-0 flex list-none flex-wrap gap-1.5 p-0 text-table"
		>
			{props.chips.map(({ key, text }) => (
				<li
					key={key}
					className="inline-flex items-center gap-1 rounded-control border border-line bg-surface ps-2 text-[13px]"
				>
					{text}
					<button
						type="button"
						aria-label={t("market.filters.remove", { filter: text })}
						onClick={() => props.onRemove(key)}
						className="press grid size-6 cursor-pointer place-items-center text-muted hover:bg-panel hover:text-text focus-visible:outline-2 focus-visible:outline-action"
					>
						<X aria-hidden className="size-3.5" />
					</button>
				</li>
			))}
		</ul>
	);
}
