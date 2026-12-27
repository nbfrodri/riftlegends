import type { CareerFinances, MarketOverview } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { EstimatedText } from "../estimated-mark";
import { usePlaces } from "../market/market-header";
import { useMoney } from "../money";
import { Figure } from "./figure";
import { useFinanceDetails } from "./finance-details";
import { limitParts, seasonFlow } from "./finance-flow";
import { Key, partStyle, TONES } from "./limit-bar";

// Over the contracts of the squad (plan 15, N2): what is left for wages, who
// takes the rest of the cap and how many players there are.

type Part = ReturnType<typeof limitParts>[number];

/** The staff in a darker shade: both are wages already signed. */
const fillOf = ({ key, tone }: Part) =>
	key === "staff" ? "bg-spent/55" : TONES[tone];

const BIG =
	"font-bold font-display text-[clamp(30px,2.75vw,50px)] tabular-nums leading-none tracking-[-0.03em]";
const BOX = "grid shrink-0 justify-items-start gap-1.5 whitespace-nowrap";

export function WageSummary({
	finances,
	overview,
}: {
	finances: CareerFinances;
	overview: MarketOverview;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const details = useFinanceDetails(finances, seasonFlow(finances));
	const places = usePlaces(overview.limits);
	const { by, cap, left } = finances.wageLimit;
	const { players, min } = overview.limits.roster;
	const isOver = left < 0;
	const isGuess = by === "league" && finances.leagueCap?.estimated;
	const parts = limitParts({ finances, limit: "wages" });
	return (
		<section
			aria-label={t("career.finances.wages")}
			className="flex shrink-0 items-center gap-[clamp(20px,2.5vw,48px)] bg-panel px-5 py-[clamp(12px,1.9vh,22px)] text-[15px] leading-none"
		>
			<div className={BOX}>
				<Figure
					detail={details.limit("wages")}
					className={cn(BIG, isOver ? "text-bad" : left > 0 && "text-good")}
				>
					{short(Math.abs(left))}
				</Figure>{" "}
				<span className={cn(isOver && "text-bad")}>
					{t(isOver ? "market.limit.wagesOver" : "market.limit.wages")}
				</span>
			</div>
			<div className="grid min-w-0 flex-1 gap-2.5">
				<div className="flex h-5 gap-[2px]">
					{parts.map((part) => (
						<Figure
							key={part.key}
							detail={details.part("wages", part)}
							className={cn("min-w-0", fillOf(part))}
							style={partStyle(part.drawn)}
						/>
					))}
				</div>
				<p className="flex flex-wrap gap-x-5 gap-y-1.5 text-[14px]">
					{parts.map(
						(part) =>
							part.key !== "over" && (
								<Key
									key={part.key}
									fill={fillOf(part)}
									label={
										part.key === "free"
											? t("career.squad.free")
											: details.part("wages", part).label
									}
								>
									{short(part.value)}
								</Key>
							),
					)}
					<span className="ml-auto text-muted">
						{t("career.finances.cap")}{" "}
						<b className="font-semibold text-text">
							{isGuess ? (
								<EstimatedText>{short(cap)}</EstimatedText>
							) : (
								short(cap)
							)}
						</b>
					</span>
				</p>
			</div>
			<div className={BOX}>
				<Figure
					detail={places}
					className={cn(BIG, players < min && "text-bad")}
				>
					{players}
				</Figure>{" "}
				<span>
					{t("market.squad.players", { count: players })}
					{players < min && (
						<span className="text-bad">
							{`, ${t("market.squad.missing", { count: min - players })}`}
						</span>
					)}
				</span>
			</div>
		</section>
	);
}
