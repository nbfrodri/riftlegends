import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";
import { Label } from "./figures";

/** What the user's club has for something, before and after an answer. */
export function MoneyAfter({
	what,
	now,
	then,
}: {
	what: "transfers" | "wages";
	now: number;
	then: number;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const [less, more] = [Math.min(now, then), Math.max(now, then)].map(
		(amount) => Math.max(0, amount),
	) as [number, number];
	const share = (amount: number) => ({
		width: `${more ? (100 * amount) / more : 0}%`,
	});
	const isMore = then > now;
	return (
		<span className="grid gap-1.5">
			<span className="flex items-baseline justify-between text-[14px] leading-none">
				<Label>{t(`contract.answer.${what}`)}</Label>
				<span className="text-muted">
					{t(isMore ? "contract.answer.wouldHave" : "contract.answer.left")}{" "}
					<b
						className={cn(
							"text-[16px] tabular-nums",
							then < 0 ? "text-bad" : "text-good",
						)}
					>
						{short(then)}
					</b>
				</span>
			</span>
			<span aria-hidden="true" className="flex h-3 bg-surface">
				<i className={isMore ? "bg-text" : "bg-good"} style={share(less)} />
				<i
					className={isMore ? "bg-good" : "bg-spent"}
					style={share(more - less)}
				/>
			</span>
		</span>
	);
}
