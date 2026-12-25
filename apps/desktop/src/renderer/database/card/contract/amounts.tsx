import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";
import { Big, Label } from "./figures";

// Salaries on one scale, in full: two that are close would round to the same
// figure in millions (#1620).

const COLOR = {
	asks: "bg-warn",
	youOffered: "bg-action",
	theyOffer: "bg-action",
	now: "bg-text",
} as const;

export interface Amount {
	readonly of: keyof typeof COLOR;
	readonly dollars: number;
	/** The one that matters, larger. */
	readonly main?: boolean;
}

export function Amounts({ lines }: { lines: readonly Amount[] }) {
	const { t } = useTranslation();
	const { money } = useMoney();
	const top = Math.max(1, ...lines.map(({ dollars }) => dollars));
	return (
		<dl className="grid gap-3">
			{lines.map(({ of, dollars, main = false }) => (
				<div key={of} className="grid gap-1.5">
					<span className="flex items-end justify-between gap-2">
						<dt className="leading-none">
							<Label>{t(`contract.answer.${of}`)}</Label>
						</dt>
						<dd className="leading-none">
							<Big size={main ? 24 : 16}>{money(dollars)}</Big>
						</dd>
					</span>
					<span aria-hidden="true" className="block h-2 bg-surface">
						<i
							className={cn("block h-full", COLOR[of])}
							style={{ width: `${(100 * dollars) / top}%` }}
						/>
					</span>
				</div>
			))}
		</dl>
	);
}
