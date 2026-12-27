import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ComponentProps, ReactNode } from "react";

/**
 * One of a few cards to choose from: a native radio, so the arrow keys walk
 * them.
 * The rest of the props are of the label, such as those of its tooltip.
 */
export function CardRadio({
	group,
	label,
	checked,
	onPick,
	className,
	children,
	...rest
}: Omit<ComponentProps<"label">, "onChange"> & {
	/** Shared by the cards of the same choice. */
	group: string;
	/** Everything the drawing says. */
	label: string;
	checked: boolean;
	onPick: () => void;
	children: ReactNode;
}) {
	return (
		<label
			{...rest}
			className={cn(
				"press relative cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-action has-focus-visible:outline-offset-2",
				className,
			)}
		>
			<input
				type="radio"
				name={group}
				aria-label={label}
				checked={checked}
				onChange={onPick}
				className="absolute size-px opacity-0"
			/>
			{children}
		</label>
	);
}
