import type {
	MarketAppraisal,
	MoneyRange,
	QueryParams,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { useCareerSession } from "../careers/career-session";
import { useContentDatabase } from "../competition/season";
import { useAppraisal } from "./market-data";
import { useMoneyRange } from "./value-text";

type Reason = MarketAppraisal["reasons"][number];

const WEIGHTS = [1, 2, 3] as const;

/** What a reason says; a low level is not an average one, as on its scale. */
const reasonKey = ({ part, effect, weight }: Reason) =>
	part === "level" && effect === "down" && weight === 3
		? ("market.reason.level.low" as const)
		: (`market.reason.${part}.${effect}` as const);

/** Why a value is what it is: its words, each with how much it weighs. */
function Reasons({ reasons }: { reasons: readonly Reason[] }) {
	const { t } = useTranslation();
	return (
		<span className="mt-1.5 grid grid-cols-[auto_auto] items-center gap-x-5 gap-y-1.5">
			{reasons.map((reason) => (
				<span key={reason.part} className="contents">
					<span>{t(reasonKey(reason))}</span>
					<span className="flex gap-[2px]">
						{WEIGHTS.map((step) => (
							<span
								key={step}
								className={cn(
									"h-2 w-7",
									step > reason.weight
										? "bg-surface"
										: reason.effect === "up"
											? "bg-good"
											: "bg-bad",
								)}
							/>
						))}
					</span>
				</span>
			))}
		</span>
	);
}

/** The name of whoever estimates; `null` with nobody to ask. */
function useAppraiserName(by: string | null | undefined) {
	const session = useCareerSession()?.session ?? 0;
	const { data } = useContentDatabase(session);
	return data?.staff?.members.find(({ id }) => id === by)?.name ?? null;
}

/** «1,2–1,6 M$» in big; its tooltip says who estimates it and why (U6). */
export function ValueFigure({
	person,
	value,
	className,
}: {
	person: QueryParams<"market.appraisal">;
	value: MoneyRange;
	/** Its size. */
	className: string;
}) {
	const { t } = useTranslation();
	const { short, spoken } = useMoneyRange();
	const { data } = useAppraisal(person);
	const name = useAppraiserName(data?.by);
	const source =
		data &&
		(name ? t("market.appraisal.by", { name }) : t("market.appraisal.nobody"));
	const reasons = data?.reasons ?? [];
	const label = [
		`${t("market.column.value")}: ${spoken(value)}`,
		...(source ? [source] : []),
		...reasons.map(
			(reason) =>
				`${t(reasonKey(reason))}: ${t(`market.weight.${reason.effect}.${reason.weight as (typeof WEIGHTS)[number]}`)}`,
		),
	].join(". ");
	return (
		<Tooltip
			heading={t("market.column.value")}
			content={source ?? ""}
			extra={reasons.length > 0 ? <Reasons reasons={reasons} /> : undefined}
		>
			<div
				role="img"
				aria-label={label}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className={cn(
					"w-fit whitespace-nowrap font-bold font-display tabular-nums leading-none tracking-[-0.03em]",
					className,
				)}
			>
				{short(value)}
			</div>
		</Tooltip>
	);
}
