import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";

/** What an offer leaves of a limit of the user's club, or takes too much. */
export function Room({
	name,
	now,
	then,
}: {
	name: string;
	now: number;
	then: number;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const isOver = then < 0;
	const left = Math.max(0, then);
	const used = Math.max(0, now - then);
	const share = (amount: number) => ({
		width: `${(100 * amount) / Math.max(1, left + used)}%`,
	});
	return (
		<span className="grid gap-1.5">
			<span className="flex justify-between gap-1 whitespace-nowrap text-[13px] text-muted leading-none">
				{name}
				<span>
					{isOver && `${t("contract.form.missing")} `}
					<b className={cn("tabular-nums", isOver ? "text-bad" : "text-good")}>
						{short(Math.abs(then))}
					</b>
				</span>
			</span>
			<span aria-hidden="true" className="flex h-2.5 bg-surface">
				<i className="bg-good" style={share(left)} />
				<i className={isOver ? "bg-bad" : "bg-spent"} style={share(used)} />
			</span>
		</span>
	);
}
