import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { useMoney, type WrittenMoney } from "../../../money";

/**
 * A figure of money that can be written over (plan 17, A1; #1886): whole or in
 * millions. It counts on leaving it or with Enter, so that half a figure is
 * never previewed; what is not a figure leaves the one there was.
 */
export function MoneyField({
	label,
	value,
	format,
	invalid,
	disabled,
	onChange,
}: {
	label: string;
	value: number;
	format: (dollars: number) => string;
	invalid: boolean;
	disabled: boolean;
	onChange: (written: WrittenMoney) => void;
}) {
	const { figure, parse } = useMoney();
	const [draft, setDraft] = useState<string | null>(null);
	const input = useRef<HTMLInputElement>(null);
	/** Entered with the mouse, whose click would leave nothing selected. */
	const isEntering = useRef(false);
	const isOpen = draft !== null;
	useLayoutEffect(() => {
		if (isOpen) input.current?.select();
	}, [isOpen]);
	const isWritten = draft !== null && draft !== figure(value);
	const take = () => {
		const written = isWritten ? parse(draft) : null;
		if (written) onChange(written);
		setDraft(null);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (!isWritten || (event.key !== "Enter" && event.key !== "Escape")) return;
		// Enter sends the offer, and Escape closes the card, only from a figure
		// already taken.
		event.preventDefault();
		event.stopPropagation();
		if (event.key === "Enter") take();
		else setDraft(null);
	};
	return (
		<input
			ref={input}
			type="text"
			inputMode="decimal"
			autoComplete="off"
			spellCheck={false}
			aria-label={label}
			aria-invalid={invalid || undefined}
			disabled={disabled}
			value={draft ?? format(value)}
			onPointerDown={({ currentTarget }) => {
				isEntering.current = document.activeElement !== currentTarget;
			}}
			onClick={({ currentTarget }) => {
				if (isEntering.current) currentTarget.select();
				isEntering.current = false;
			}}
			onFocus={() => setDraft(figure(value))}
			onChange={({ target }) => setDraft(target.value)}
			onBlur={take}
			onKeyDown={onKeyDown}
			className={cn(
				"field-sizing-content min-w-16 border bg-canvas px-2.5 py-1.5 text-right font-bold font-display text-[19px] tabular-nums leading-none tracking-[-0.03em] outline-offset-2 hover:border-muted focus-visible:outline-2 focus-visible:outline-action",
				invalid ? "border-bad text-bad" : "border-line",
			)}
		/>
	);
}
