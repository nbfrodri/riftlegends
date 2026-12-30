import { AlertDialog as Primitive } from "@base-ui/react/alert-dialog";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { withState } from "../lib/utils";
import { buttonStyle } from "./button";

// A confirmation before an action that cannot be undone (plan 32): a Caja
// panel over a dimmed window. It never closes on an outside click; Escape and
// Cancel close it, and focus starts on Cancel (the first button) and returns
// to the trigger. It fades in 150 ms, at once with reduced motion.

type Variant = Parameters<typeof buttonStyle>[0];

const button = (variant: Variant) =>
	`cursor-pointer data-disabled:cursor-default ${buttonStyle(variant)}`;

export const AlertDialog = Primitive.Root;

/**
 * The same Caja panel for something to read, not to confirm (#1202). Base UI's
 * dialog also closes on an outside press, and then gives focus back to the
 * trigger. Use it with `DialogTrigger` and the content and buttons below.
 */
export const Dialog = DialogPrimitive.Root;

export function DialogTrigger({
	variant = "secondary",
	className,
	...props
}: DialogPrimitive.Trigger.Props & { variant?: Variant }) {
	return (
		<DialogPrimitive.Trigger
			data-slot="dialog-trigger"
			className={withState(button(variant), className)}
			{...props}
		/>
	);
}

export function AlertDialogTrigger({
	variant = "secondary",
	className,
	...props
}: Primitive.Trigger.Props & { variant?: Variant }) {
	return (
		<Primitive.Trigger
			data-slot="alert-dialog-trigger"
			className={withState(
				`cursor-pointer data-disabled:cursor-default ${buttonStyle(variant)}`,
				className,
			)}
			{...props}
		/>
	);
}

const fade =
	"transition-opacity duration-150 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none";

/**
 * The popup: its title names the dialog, its description explains it and an
 * optional body, such as a list to choose from, goes before the buttons.
 */
export function AlertDialogContent({
	title,
	description,
	body,
	children,
	className,
	initialFocus,
}: {
	title: ReactNode;
	description: ReactNode;
	body?: ReactNode;
	/** The buttons, Cancel first. */
	children: ReactNode;
	className?: string;
	/** What takes the focus on opening, instead of the first control. */
	initialFocus?: () => HTMLElement | null;
}) {
	return (
		<Primitive.Portal>
			<Primitive.Backdrop
				data-slot="dialog-backdrop"
				className={`fixed inset-0 z-50 bg-canvas/80 ${fade}`}
			/>
			<Primitive.Popup
				data-slot="alert-dialog"
				{...(initialFocus && { initialFocus })}
				className={withState(
					`fixed top-1/2 left-1/2 z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 border border-line bg-panel p-6 text-text ${fade}`,
					className,
				)}
			>
				<Primitive.Title className="font-bold font-display text-[clamp(18px,1.6vw,24px)] leading-[1.1] tracking-[-0.045em]">
					{title}
				</Primitive.Title>
				<Primitive.Description className="mt-2 text-muted">
					{description}
				</Primitive.Description>
				{body}
				<div className="mt-6 flex justify-end gap-3">{children}</div>
			</Primitive.Popup>
		</Primitive.Portal>
	);
}

export function AlertDialogCancel({
	className,
	...props
}: Primitive.Close.Props) {
	return (
		<Primitive.Close
			data-slot="alert-dialog-cancel"
			className={withState(button("secondary"), className)}
			{...props}
		/>
	);
}

/** Runs its `onClick` and closes the dialog. */
export function AlertDialogAction({
	className,
	...props
}: Primitive.Close.Props) {
	return (
		<Primitive.Close
			data-slot="alert-dialog-action"
			className={withState(button("default"), className)}
			{...props}
		/>
	);
}
