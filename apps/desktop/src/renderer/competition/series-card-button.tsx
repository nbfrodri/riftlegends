import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";

/**
 * The box of one series in the bracket and the Swiss view: a button with a
 * roving tab stop, arrow-key handling from the view, and the Caja tooltip
 * props. Disabled-looking (not disabled) when the series cannot be opened.
 */
export function SeriesCardButton({
	label,
	focusable,
	onOpen,
	onFocus,
	onKeyDown,
	style,
	className,
	children,
	...rest
}: {
	label: string;
	focusable: boolean;
	onOpen: (() => void) | undefined;
	onFocus: () => void;
	onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
	style: CSSProperties;
	className?: string | undefined;
	children: ReactNode;
	/** The `data-tooltip*` props of the Caja tooltip and the card's own `data-*` id. */
} & Record<`data-${string}`, string | undefined>) {
	return (
		<button
			{...rest}
			type="button"
			aria-label={label}
			aria-disabled={onOpen ? undefined : "true"}
			tabIndex={focusable ? 0 : -1}
			onClick={onOpen}
			onFocus={onFocus}
			onKeyDown={onKeyDown}
			style={style}
			className={cn(
				"press absolute flex cursor-pointer flex-col divide-y divide-line overflow-hidden rounded-control border border-line bg-panel text-left text-text outline-none focus-visible:ring-2 focus-visible:ring-action aria-disabled:cursor-default",
				onOpen && "hover:border-muted hover:bg-surface",
				className,
			)}
		>
			{children}
		</button>
	);
}
