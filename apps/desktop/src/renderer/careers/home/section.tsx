import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";

// The type of the career's home (plan 14, I2): its blocks grow with the window.
// In `cn`, a size goes before a leading: it would drop one that comes earlier.

export const small = "text-[clamp(13px,0.95vw,17px)]";
export const body = "text-[clamp(14px,1vw,18px)]";
/** The figures of the board: its trust and its money. */
export const big = "text-[clamp(16px,1.4vw,26px)]";
export const figure =
	"font-bold font-display leading-none tracking-[-0.03em] whitespace-nowrap";

/**
 * Something on the home that opens what it tells about. Each button adds its
 * own `cursor-pointer`, where the guard of the hand cursor looks for it.
 */
export const opens =
	"press outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-action";

/** A block of the home's lower row, named by its heading. */
export function HomeSection({
	title,
	side,
	children,
}: {
	title: string;
	/** What stands next to the heading: a detail of it or an action. */
	side?: ReactNode;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className="flex min-h-0 min-w-0 flex-col gap-2"
		>
			<div className="flex h-7 items-center gap-2">
				<h2
					id={id}
					className="min-w-0 truncate font-semibold text-[clamp(15px,1.15vw,20px)] leading-none"
				>
					{title}
				</h2>
				{side}
			</div>
			{children}
		</section>
	);
}

/** A row of a home table, ours marked. */
export const rowTone = (mine: boolean) =>
	cn(body, "tabular-nums", mine && "bg-surface font-bold");

/** The crest of a team in a row of a home card. */
export const rowCrest = "h-[clamp(18px,2.8vh,28px)] w-[clamp(24px,2vw,36px)]";

/** What stands next to a heading and opens the whole of its card. */
export function OpenWhole({
	onClick,
	children,
}: {
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			className={cn(
				opens,
				small,
				"ms-auto shrink-0 cursor-pointer text-action",
			)}
			onClick={onClick}
		>
			{children}
		</button>
	);
}
