import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CalendarDays, CalendarX, Check, Clock, Minus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
	AtPlace,
	percent,
	placeOn,
	Stretch,
	Usual,
} from "../../market/usual-range";
import { useMoneyRange } from "../../market/value-text";
import { Crest, display } from "../news/drawing-parts";
import type { Ending, Letter } from "./letter";
import { Scene } from "./scene";

// The message that is open: its people, one figure and the button to where it
// is answered (plan 56, design A).

const MARKS = {
	good: { Icon: Check, ring: "bg-good" },
	bad: { Icon: X, ring: "bg-bad" },
	other: { Icon: Minus, ring: "bg-muted" },
} as const;

/** How it ended, by its shape and not only its colour. */
export function EndMark({ end, size }: { end: Ending; size: number }) {
	if (end === "late")
		return (
			<CalendarX
				aria-hidden="true"
				size={size}
				className="shrink-0 text-muted"
			/>
		);
	const { Icon, ring } = MARKS[end];
	return (
		<span
			aria-hidden="true"
			className={cn(
				"grid shrink-0 place-items-center rounded-full text-on-action",
				ring,
			)}
			style={{ width: size, height: size }}
		>
			<Icon size={size * 0.62} strokeWidth={3} />
		</span>
	);
}

/** One figure, over the foot of the scene. */
function Plate({ figure, team, clubs }: Letter) {
	if (!figure) return null;
	return (
		<span className="absolute bottom-0 left-0 flex items-center gap-4 whitespace-nowrap bg-canvas px-5 py-3">
			{clubs.length === 0 && team !== null && (
				<Crest club={team} className="h-12 w-14" />
			)}
			<span>
				<b className={cn("block text-[44px]", display)}>{figure.value}</b>
				<span className="mt-1.5 block text-[14px] text-muted leading-tight">
					{figure.what}
				</span>
			</span>
		</span>
	);
}

/** Where a figure falls in what is normal for the player. */
function Lane({ range, amount }: NonNullable<Letter["normal"]>) {
	const { t } = useTranslation();
	const { short } = useMoneyRange();
	const place = placeOn(Math.max(range.max, amount) * 1.15);
	const [from, to] = [place(range.min), place(range.max)];
	return (
		<Usual
			of="price"
			range={range}
			mark={null}
			className="grid gap-2 text-[13px] text-muted"
		>
			<span className="relative h-3 bg-canvas">
				<Stretch from={from} to={to} className="bg-spent" />
				<i
					className="absolute -inset-y-[5px] w-[5px] -translate-x-1/2 bg-text"
					style={{ left: percent(place(amount)) }}
				/>
			</span>
			<AtPlace at={(from + to) / 2}>
				{t("contract.answer.normal")}{" "}
				<b className="text-text tabular-nums">{short(range)}</b>
			</AtPlace>
		</Usual>
	);
}

export function Message({
	letter,
	until,
	date,
	oldTeam,
	isOfNow,
}: {
	letter: Letter;
	/** Until when it waits for an answer; `null` if there is no hurry. */
	until?: string | null;
	/** When it ended; only of what does not wait. */
	date?: string;
	/** The club it was for, if the user has left it. */
	oldTeam: string | null;
	isOfNow: boolean;
}) {
	const { title, detail, normal, outcome, action } = letter;
	return (
		<article className="flex min-h-0 min-w-0 flex-col bg-panel">
			<div className="relative min-h-0 flex-1 overflow-hidden bg-surface [container-type:size]">
				<Scene letter={letter} isOfNow={isOfNow} />
				<Plate {...letter} />
			</div>
			<div className="flex shrink-0 items-end gap-8 p-5">
				<div aria-live="polite" className="grid min-w-0 flex-1 gap-2">
					<h2
						className={cn(
							"text-[clamp(26px,2.1vw,40px)]",
							display,
							"whitespace-normal text-balance leading-[1.12]",
						)}
					>
						{title}
					</h2>
					{detail && (
						<p className="text-[16px] text-muted leading-snug">{detail}</p>
					)}
					{outcome && (
						<p className="flex items-center gap-2 text-[16px]">
							<EndMark end={outcome.end} size={22} />
							{outcome.text}
						</p>
					)}
				</div>
				<div className="grid w-[230px] shrink-0 gap-4">
					{normal && <Lane {...normal} />}
					{until && (
						<p className="flex items-center gap-2 text-[15px] text-warn">
							<Clock aria-hidden="true" className="size-[18px]" />
							{until}
						</p>
					)}
					{date && (
						<p className="flex items-center gap-2 text-[15px] text-muted">
							<CalendarDays aria-hidden="true" className="size-[18px]" />
							{date}
							{oldTeam !== null && <Crest club={oldTeam} className="h-6 w-8" />}
						</p>
					)}
					{action && (
						<Button
							variant={date ? "secondary" : "default"}
							disabled={!action.open}
							onClick={(event) => action.open?.(event.currentTarget)}
							className="px-6 py-2.5 text-[15px]"
						>
							{action.label}
						</Button>
					)}
				</div>
			</div>
		</article>
	);
}
