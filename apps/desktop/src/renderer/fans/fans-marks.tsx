import type { CareerClubFans } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { type FansText, toneOf } from "./club-fans";

/** The arrow of a change, in its colour. */
export function TrendArrow({
	direction,
	size,
}: {
	direction: number;
	size: number;
}) {
	const Icon = direction > 0 ? ArrowUp : direction < 0 ? ArrowDown : Minus;
	return (
		<Icon
			size={size}
			strokeWidth={3}
			aria-hidden="true"
			className={cn("shrink-0", toneOf(direction))}
		/>
	);
}

/** One mark, never two: the places won or lost, or how the fans go if none. */
export function FansChange({
	text: { change },
	size,
	className,
}: {
	text: FansText;
	/** Of the arrow, in px. */
	size: number;
	className?: string;
}) {
	if (!change) return null;
	const { direction, shown } = change;
	return (
		<span
			className={cn(
				"inline-flex items-center gap-[0.15em] font-bold tabular-nums leading-none",
				toneOf(direction),
				className,
			)}
		>
			<TrendArrow direction={direction} size={size} />
			{shown}
		</span>
	);
}

type Line = FansText["changeLines"][number];

/** Signed amounts, one on each line. */
const AmountLines = ({ lines }: { lines: readonly Line[] }) => (
	<span className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-5 gap-y-1">
		{lines.map(({ key, label, amount, text }) => (
			<span key={key} className="contents">
				<span>{label}</span>
				<span
					className={cn(
						"text-right font-semibold tabular-nums",
						toneOf(amount),
					)}
				>
					{text}
				</span>
			</span>
		))}
	</span>
);

/** Every reason, which adds up to what the fans changed, and the sponsors. */
export const MoneyLines = ({ text }: { text: FansText }) => (
	<>
		<AmountLines lines={text.reasonLines} />
		<span className="mt-1.5 block border-line border-t">
			<AmountLines lines={text.changeLines} />
		</span>
	</>
);

/** Its share, which is the game's estimate, and every reason in money. */
function FansTooltip({
	fans,
	text,
	children,
}: {
	fans: CareerClubFans;
	text: FansText;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	return (
		<Tooltip
			heading={text.placeInLeague}
			content={text.share}
			side="bottom"
			extra={
				fans.moved ? <MoneyLines text={text} /> : t("career.fans.firstCard")
			}
		>
			<div
				role="img"
				aria-label={
					fans.moved
						? text.spoken
						: `${text.spoken}. ${t("career.fans.firstCard")}`
				}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
				tabIndex={0}
				className="inline-flex w-fit items-center gap-2.5"
			>
				{children}
			</div>
		</Tooltip>
	);
}

/** Under the name of a club in its card (plan 30, U1). */
export const FansLine = ({
	fans,
	text,
}: {
	fans: CareerClubFans;
	text: FansText;
}) => (
	<FansTooltip fans={fans} text={text}>
		<span>{text.placeInLeague}</span>
		<FansChange text={text} size={15} />
	</FansTooltip>
);
