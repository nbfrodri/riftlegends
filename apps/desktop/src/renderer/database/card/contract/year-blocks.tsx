import { MAX_CONTRACT_YEARS } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";

const YEARS = Array.from({ length: MAX_CONTRACT_YEARS }, (_, at) => at + 1);

/** Until when he signs: a block for each season, lit up to the last (#1886). */
export function YearBlocks({
	from,
	least,
	value,
	disabled,
	onChange,
}: {
	/** The season in play. */
	from: number;
	/** The fewest years the rules allow. */
	least: number;
	value: number;
	disabled: boolean;
	onChange: (years: number) => void;
}) {
	const { t } = useTranslation();
	const name = useId();
	return (
		<fieldset
			aria-label={t("contract.form.years")}
			className="grid grid-cols-3 gap-1.5"
		>
			{YEARS.map((years) => {
				const isShort = years < least;
				return (
					<label
						key={years}
						className={cn(
							"relative grid h-9 place-items-center font-bold text-[15px] tabular-nums has-focus-visible:outline-2 has-focus-visible:outline-action has-focus-visible:outline-offset-2",
							years <= value
								? "bg-action text-on-action"
								: "border border-line text-muted",
							isShort || disabled
								? "cursor-default"
								: "press cursor-pointer hover:bg-text hover:text-on-action",
						)}
					>
						<input
							type="radio"
							name={name}
							aria-label={t("contract.form.until", { year: from + years - 1 })}
							checked={years === value}
							disabled={isShort || disabled}
							onChange={() => onChange(years)}
							className="absolute size-px opacity-0"
						/>
						<span aria-hidden="true">{from + years - 1}</span>
					</label>
				);
			})}
		</fieldset>
	);
}
