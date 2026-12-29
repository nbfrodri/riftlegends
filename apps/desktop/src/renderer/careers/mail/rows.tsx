import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Crest, display } from "../news/drawing-parts";
import { EndMark } from "./end-mark";
import { isOfClub, type Letter } from "./letter";
import { Thumb } from "./scene";

// The two lists next to the open message: what waits for an answer, by days,
// and what is only to read (plan 56, design A).

interface Row {
	readonly id: string;
	readonly letter: Letter;
	readonly isNew: boolean;
}
export interface WaitingRow extends Row {
	/** The days left; `null` if there is no hurry. */
	readonly days: number | null;
}
export interface KeptRow extends Row {
	readonly date: string;
	/** The club it was for, if the user has left it. */
	readonly oldTeam: string | null;
}
interface Picked {
	readonly open: string;
	readonly onOpen: (id: string) => void;
}

/** From this many on, they are lower and scroll on their own. */
const CROWD = 5;

const row =
	"press flex w-full min-w-0 items-center gap-3 overflow-hidden border-2 pr-3 text-left";
const chosen = "border-action bg-canvas";

/** Keeps the open row whole in `box`, which is all that scrolls. */
function useOpenInView(
	box: RefObject<HTMLElement | null>,
	rows: readonly Row[],
	open: string,
) {
	const at = rows.findIndex(({ id }) => id === open);
	useLayoutEffect(() => {
		const list = box.current;
		const item = list?.querySelectorAll("li")[at];
		if (!list || !item) return;
		// Their edges fall between pixels: one to spare, and no border is cut.
		const [row, view] = [item, list].map((el) => el.getBoundingClientRect());
		if (!row || !view) return;
		if (row.top < view.top) list.scrollTop -= Math.ceil(view.top - row.top);
		else if (row.bottom > view.bottom)
			list.scrollTop += Math.ceil(row.bottom - view.bottom) + 1;
	}, [box, at]);
}

function New() {
	const { t } = useTranslation();
	return (
		<span className="shrink-0 bg-action px-1.5 py-0.5 font-semibold text-[13px] text-on-action leading-none">
			{t("career.mail.new")}
		</span>
	);
}

function Days({ days }: { days: number }) {
	const { t } = useTranslation();
	return (
		<span className="flex items-baseline gap-1 text-warn">
			{days === 0 ? (
				<b className="text-[15px]">{t("career.mail.today")}</b>
			) : (
				<>
					<b className={cn("text-[19px]", display)}>{days}</b>{" "}
					<span className="text-[13px]">
						{t("career.mail.days", { count: days })}
					</span>
				</>
			)}
		</span>
	);
}

export function WaitingList({
	rows,
	list,
	open,
	onOpen,
}: Picked & {
	rows: readonly WaitingRow[];
	list: RefObject<HTMLUListElement | null>;
}) {
	const { t } = useTranslation();
	const isCrowd = rows.length > CROWD;
	useOpenInView(list, rows, open);
	return (
		<ul
			ref={list}
			aria-label={t("career.mail.waits")}
			className={cn(
				"grid shrink-0 gap-1",
				isCrowd &&
					"relative max-h-[56%] pb-px scroll-edge-[8px] overflow-y-auto",
			)}
		>
			{rows.map(({ id, letter, days, isNew }) => (
				<li key={id} className="grid">
					<button
						type="button"
						onClick={() => onOpen(id)}
						aria-current={id === open || undefined}
						className={cn(
							row,
							"cursor-pointer",
							isCrowd ? "h-[62px]" : "h-[84px]",
							id === open
								? chosen
								: "border-transparent bg-surface hover:border-text",
						)}
					>
						<Thumb
							letter={letter}
							className={cn("h-full", isCrowd ? "w-[60px]" : "w-[76px]")}
						/>
						<b
							className={cn(
								"line-clamp-3 min-w-0 flex-1 font-semibold",
								isCrowd
									? "text-[14px] leading-[1.2]"
									: "text-[15px] leading-[1.3]",
								id === open && "text-action",
							)}
						>
							{letter.title}
						</b>{" "}
						<span className="flex shrink-0 flex-col items-end gap-1.5">
							{days !== null && <Days days={days} />} {isNew && <New />}
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

export function KeptList({
	rows,
	open,
	onOpen,
	label,
	list,
	onMore,
}: Picked & {
	rows: readonly KeptRow[];
	/** The id of its heading. */
	label: string;
	list: RefObject<HTMLUListElement | null>;
	/** Reads the older ones; absent without more. */
	onMore: (() => void) | undefined;
}) {
	const { t } = useTranslation();
	const box = useRef<HTMLDivElement>(null);
	useOpenInView(box, rows, open);
	return (
		<div
			ref={box}
			className="relative flex min-h-0 flex-1 pb-px scroll-edge-[8px] flex-col gap-[2px] overflow-y-auto"
		>
			<ul ref={list} aria-labelledby={label} className="grid gap-[2px]">
				{rows.map(({ id, letter, date, isNew, oldTeam }) => (
					<li key={id} className="grid">
						<button
							type="button"
							onClick={() => onOpen(id)}
							aria-current={id === open || undefined}
							className={cn(
								row,
								"cursor-pointer",
								"h-[52px] hover:bg-surface",
								id === open ? chosen : "border-transparent bg-panel",
							)}
						>
							<Thumb letter={letter} className="h-full w-[44px]" />
							<span
								className={cn(
									"line-clamp-2 min-w-0 flex-1 text-[13px] leading-tight",
									isNew ? "font-semibold" : "text-muted",
									id === open && "text-action",
								)}
							>
								{letter.title}
							</span>{" "}
							{oldTeam !== null && (
								<span className={isOfClub(letter) ? "sr-only" : "flex"}>
									<Crest club={oldTeam} className="h-5 w-6" />
								</span>
							)}
							{/* A new one only says so; the reader is told how it ended. */}
							<span
								className={
									isNew
										? "sr-only"
										: "flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px] text-muted"
								}
							>
								{letter.outcome && (
									<>
										<EndMark end={letter.outcome.end} size={16} />
										<span className="sr-only">{letter.outcome.text}</span>{" "}
									</>
								)}
								{date}
							</span>{" "}
							{isNew && <New />}
						</button>
					</li>
				))}
			</ul>
			{onMore && (
				<button
					type="button"
					onClick={onMore}
					className="press h-[40px] shrink-0 cursor-pointer bg-panel font-semibold text-[13px] hover:bg-surface"
				>
					{t("career.mail.older")}
				</button>
			)}
		</div>
	);
}
