import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Fragment, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";

/** What the card of a year needs to be one of the row (`CardRadio`). */
export interface YearChoice {
	readonly group: string;
	readonly checked: boolean;
	readonly onPick: () => void;
}

/**
 * Years to choose from, a column each; then, in a young career, the ones that
 * are still to come.
 */
export function YearColumns<T extends { readonly year: number }>({
	years,
	columns,
	height,
	year,
	onPick,
	labelOf,
	aheadClassName,
	children,
}: {
	/** In a row. */
	years: readonly T[];
	/** As many as `years` or more. */
	columns: number;
	/** In pixels. */
	height: number;
	/** The chosen one. */
	year: number;
	onPick: (year: number) => void;
	labelOf: (year: number) => string;
	/** Puts the years to come in line with the others. */
	aheadClassName: string;
	children: (entry: T, choice: YearChoice, at: number) => ReactNode;
}) {
	const { t } = useTranslation();
	const group = useId();
	const next = (years.at(-1)?.year ?? year) + 1;
	return (
		<div
			role="radiogroup"
			aria-label={t("history.yearByYear")}
			className="absolute inset-x-0 top-0 grid"
			style={{
				gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
				height,
			}}
		>
			{years.map((entry, at) => (
				<Fragment key={entry.year}>
					{children(
						entry,
						{
							group,
							checked: entry.year === year,
							onPick: () => onPick(entry.year),
						},
						at,
					)}
				</Fragment>
			))}
			{Array.from({ length: columns - years.length }, (_, at) => next + at).map(
				(later) => (
					<span
						key={later}
						aria-hidden="true"
						className={cn(
							"self-end text-center text-[14px] text-line leading-none",
							aheadClassName,
						)}
					>
						{labelOf(later)}
					</span>
				),
			)}
		</div>
	);
}
