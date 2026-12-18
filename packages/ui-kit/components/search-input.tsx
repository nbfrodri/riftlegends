import { X } from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { cn } from "../lib/utils";
import { IconButton } from "./icon-button";

type SearchInputProps = Omit<
	ComponentProps<"input">,
	"type" | "value" | "onChange" | "className"
> & {
	value: string;
	onValueChange: (value: string) => void;
	/** Accessible name and tooltip of the clear button. */
	clearLabel: string;
	/** Sizes the whole field (input and button). */
	className?: string;
	inputClassName?: string;
};

/**
 * A search field with its own clear button, shown only while it has text. The
 * native one of Chromium has no hover and shows the system cursor (#1788).
 */
export function SearchInput({
	value,
	onValueChange,
	clearLabel,
	className,
	inputClassName,
	...props
}: SearchInputProps) {
	const input = useRef<HTMLInputElement>(null);
	return (
		<div className={cn("relative", className)}>
			<input
				{...props}
				ref={input}
				type="search"
				value={value}
				onChange={(event) => onValueChange(event.target.value)}
				className={cn("w-full", inputClassName, "pr-7")}
			/>
			{value !== "" && (
				<IconButton
					label={clearLabel}
					icon={X}
					onClick={() => {
						onValueChange("");
						input.current?.focus();
					}}
					className="-translate-y-1/2 absolute top-1/2 right-0.5 p-0.5 [&_svg]:size-3.5"
				/>
			)}
		</div>
	);
}
