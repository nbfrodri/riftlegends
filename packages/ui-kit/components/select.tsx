import { CSPProvider } from "@base-ui/react/csp-provider";
import { Select as Primitive } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { cn, withState } from "../lib/utils";

// Pass `items` to <Select> so <SelectValue> shows labels, not raw values. An
// option may carry a decorative `icon` (a logo); pass the chosen option's icon
// to <SelectTrigger> too. Icons never change the accessible names.

export const Select = Primitive.Root;
export const SelectValue = Primitive.Value;

/** A decorative icon before an option's text, hidden from screen readers. */
function OptionIcon({ icon }: { icon: ReactNode }) {
	return (
		<span aria-hidden="true" className="flex size-4 shrink-0 items-center">
			{icon}
		</span>
	);
}

export function SelectTrigger({
	className,
	children,
	icon,
	...props
}: Primitive.Trigger.Props & { icon?: ReactNode }) {
	return (
		<Primitive.Trigger
			data-slot="select-trigger"
			className={withState(
				"press inline-flex min-w-0 cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-control border border-line bg-surface px-2 py-[5px] text-text select-none hover:not-data-disabled:border-muted data-popup-open:border-action data-disabled:cursor-default data-disabled:text-muted",
				className,
			)}
			{...props}
		>
			{icon ? (
				<span className="flex min-w-0 items-center gap-2">
					<OptionIcon icon={icon} />
					<span className="truncate">{children}</span>
				</span>
			) : (
				children
			)}
			<Primitive.Icon
				render={
					<ChevronDown
						aria-hidden="true"
						className="size-4 shrink-0 text-muted"
					/>
				}
			/>
		</Primitive.Trigger>
	);
}

export function SelectContent({
	className,
	children,
	...props
}: Primitive.Popup.Props) {
	// Inside a modal <dialog> (the top layer), the list must live in it, or it
	// opens behind; the hidden mark finds the dialog where the select sits.
	// Fixed, so it does not widen the dialog's scroll area (#1934).
	const [dialog, setDialog] = useState<HTMLElement | null>(null);
	const findDialog = useCallback(
		(element: HTMLElement | null) =>
			setDialog(element?.closest<HTMLElement>("dialog") ?? null),
		[],
	);
	// The renderer CSP (style-src 'self') blocks the <style> Base UI would inject.
	return (
		<CSPProvider disableStyleElements>
			<span ref={findDialog} hidden />
			<Primitive.Portal container={dialog ?? undefined}>
				<Primitive.Positioner
					positionMethod="fixed"
					side="bottom"
					align="start"
					sideOffset={4}
					alignItemWithTrigger={false}
					className="z-50"
				>
					<Primitive.Popup
						data-slot="select-content"
						className={withState(
							"max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-control border border-line bg-panel py-1 text-text transition-opacity duration-100 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
							className,
						)}
						{...props}
					>
						<Primitive.List>{children}</Primitive.List>
					</Primitive.Popup>
				</Primitive.Positioner>
			</Primitive.Portal>
		</CSPProvider>
	);
}

export function SelectItem({
	className,
	children,
	icon,
	...props
}: Primitive.Item.Props & { icon?: ReactNode }) {
	return (
		<Primitive.Item
			data-slot="select-item"
			className={withState(
				cn(
					"flex cursor-pointer items-center justify-between gap-3 outline-none select-none data-disabled:cursor-default data-disabled:not-data-selected:text-muted",
					// A logo keeps its colours on a framed selection, not a filled one
					// (#1008, #1583); hover and focus ring in the text colour (#1494).
					icon
						? "border border-transparent px-2 py-1 data-highlighted:bg-surface data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-solid data-highlighted:outline-text data-selected:border-action data-selected:bg-canvas data-selected:font-semibold data-selected:text-action"
						: "px-2 py-[5px] data-highlighted:not-data-selected:bg-surface data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-solid data-highlighted:outline-action data-selected:bg-action data-selected:font-semibold data-selected:text-on-action data-selected:data-highlighted:outline-on-action",
				),
				className,
			)}
			{...props}
		>
			{icon ? (
				<span className="flex min-w-0 items-center gap-2">
					<OptionIcon icon={icon} />
					<Primitive.ItemText className="truncate">
						{children}
					</Primitive.ItemText>
				</span>
			) : (
				<Primitive.ItemText>{children}</Primitive.ItemText>
			)}
			<Primitive.ItemIndicator>
				<Check aria-hidden="true" className="size-4 shrink-0" />
			</Primitive.ItemIndicator>
		</Primitive.Item>
	);
}
