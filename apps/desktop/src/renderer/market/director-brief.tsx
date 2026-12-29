import {
	type DirectorLimits,
	MAX_CONTRACT_MONEY,
	MAX_CONTRACT_YEARS,
} from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Slider } from "@rift-legends/ui-kit/components/slider";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "../database/card/contract/money-field";
import { Photo } from "../database/staff-person";
import { meantMoney, useMoney } from "../money";
import type { useDirector } from "./director";

// What the sporting director can agree in each operation (plan 30, P5 and U4;
// #1621): the same three limits beside an offer and in Staff.

const FREE_AGENT = 100;

/** Who they are and how much they give over what is asked for (D2). */
export function DirectorLine({
	director: { person, name, level, concession },
	free,
}: {
	director: NonNullable<ReturnType<typeof useDirector>["director"]>;
	/** With someone without a club; unset, both are told. */
	free?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const percent = (tenths: number) =>
		new Intl.NumberFormat(i18n.language, {
			style: "percent",
			maximumFractionDigits: 1,
		}).format(tenths / 1000);
	return (
		<div className="flex items-center gap-3 leading-tight">
			<Photo person={{ id: person, name }} size="h-14 w-11" />
			<div className="min-w-0 flex-1">
				<b className="block truncate text-[17px]">{name}</b>
				<span className="block text-[13px] text-muted">
					{t("contract.director.gives", {
						percent: percent(free ? FREE_AGENT : concession),
					})}
				</span>
				{free === undefined && (
					<span className="block text-[13px] text-muted">
						{t("contract.director.free", { percent: percent(FREE_AGENT) })}
					</span>
				)}
			</div>
			<b className="font-bold font-display text-[26px] tabular-nums">{level}</b>
		</div>
	);
}

/** A figure they cannot pass; the end of the bar is not to have one. */
function LimitLane({
	label,
	value,
	most,
	step: units,
	format,
	disabled,
	onChange,
}: {
	label: string;
	value: number | undefined;
	/** What the club can pay today. */
	most: number;
	step: number;
	format: (dollars: number) => string;
	disabled: boolean;
	onChange: (limit: number | undefined) => void;
}) {
	const { t } = useTranslation();
	const { unit } = useMoney();
	const step = units * unit;
	const last = Math.max(1, Math.ceil(Math.max(most, value ?? 0) / step));
	const told = () =>
		value === undefined ? t("contract.director.noLimit") : format(value);
	const at = value === undefined ? 100 : (100 * value) / ((last + 1) * step);
	return (
		<div className="grid gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[14px] text-muted leading-tight">{label}</span>
				<MoneyField
					label={label}
					value={value ?? most}
					format={told}
					invalid={false}
					disabled={disabled}
					onChange={(written) =>
						onChange(
							Math.min(
								MAX_CONTRACT_MONEY,
								meantMoney(written, { least: 0, most }).dollars,
							),
						)
					}
				/>
			</div>
			<Slider
				label={label}
				min={0}
				max={last + 1}
				value={value === undefined ? last + 1 : value / step}
				onChange={(place) =>
					onChange(place > last ? undefined : Math.round(place * step))
				}
				format={told}
				disabled={disabled}
				handle="bg-text"
				lane={
					<i
						aria-hidden="true"
						className={
							value === undefined
								? "absolute inset-0 bg-spent"
								: "absolute inset-y-0 left-0 bg-action"
						}
						style={{ width: `${at}%` }}
					/>
				}
			/>
		</div>
	);
}

/** Its first handle takes the focus: a field would open to be written over. */
export const firstLimit = (brief: HTMLElement | null) =>
	brief?.querySelector<HTMLElement>("input:not([inputmode], [aria-hidden])") ??
	null;

const YEARS = Array.from({ length: MAX_CONTRACT_YEARS }, (_, at) =>
	String(at + 1),
);

export function DirectorBrief({
	value,
	most,
	hasFee = true,
	disabled = false,
	onChange,
}: {
	value: DirectorLimits;
	most: ReturnType<typeof useDirector>["most"];
	/** Whether somebody has to be paid for them. */
	hasFee?: boolean;
	disabled?: boolean;
	onChange: (next: DirectorLimits) => void;
}) {
	const { t } = useTranslation();
	const { money, short } = useMoney();
	const years = useId();
	const change = (key: keyof DirectorLimits, limit: number | undefined) => {
		const { [key]: _, ...others } = value;
		onChange(limit === undefined ? others : { ...others, [key]: limit });
	};
	return (
		<div className="grid gap-[18px]">
			{hasFee && (
				<LimitLane
					label={t("contract.director.maxFee")}
					value={value.maxFee}
					most={most.fee}
					step={10_000}
					format={short}
					disabled={disabled}
					onChange={(limit) => change("maxFee", limit)}
				/>
			)}
			<LimitLane
				label={t("contract.director.maxSalary")}
				value={value.maxSalary}
				most={most.salary}
				step={5_000}
				format={money}
				disabled={disabled}
				onChange={(limit) => change("maxSalary", limit)}
			/>
			<div className="grid gap-2">
				<span id={years} className="text-[14px] text-muted leading-tight">
					{t("contract.director.years")}
				</span>
				<SegmentedControl
					label={t("contract.director.years")}
					value={value.years === undefined ? "" : String(value.years)}
					onChange={(chosen) =>
						change("years", chosen ? Number(chosen) : undefined)
					}
					className="text-[14px]"
					options={["", ...YEARS].map((option) => ({
						value: option,
						label: option || t("contract.director.anyYears"),
						disabled,
					}))}
				/>
			</div>
		</div>
	);
}
