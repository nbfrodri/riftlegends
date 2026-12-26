import { CSPProvider } from "@base-ui/react/csp-provider";
import { Slider as BaseSlider } from "@base-ui/react/slider";
import type { ReactNode } from "react";
import { cn } from "../lib/utils";

/**
 * A single-thumb slider (Caja), styled as `RangeSlider`. The label names the
 * thumb; arrow keys, Page Up/Down, Home and End move it. With a `lane` it is a
 * wide bar, drawn by the caller, and a handle as tall over it (#1886).
 */
export function Slider(props: {
	label: string;
	min: number;
	max: number;
	step?: number | undefined;
	value: number;
	onChange: (value: number) => void;
	format?: ((value: number) => string) | undefined;
	className?: string;
	disabled?: boolean | undefined;
	lane?: ReactNode;
	/** The colour of the handle over a `lane`. */
	handle?: string | undefined;
}) {
	const format = props.format ?? String;
	const isLane = props.lane !== undefined;
	return (
		<CSPProvider disableStyleElements>
			<BaseSlider.Root
				min={props.min}
				max={props.max}
				step={props.step ?? 1}
				value={props.value}
				disabled={props.disabled ?? false}
				onValueChange={(value) => {
					if (typeof value === "number") props.onChange(value);
				}}
				className={cn("flex items-center", props.className)}
			>
				<BaseSlider.Control
					className={cn(
						"flex w-full cursor-pointer items-center data-disabled:cursor-default",
						isLane ? "h-7" : "h-4 px-1.5",
					)}
				>
					<BaseSlider.Track
						className={cn(
							"relative w-full",
							isLane ? "h-4 bg-surface" : "h-1 rounded-control bg-line",
						)}
					>
						{props.lane ?? (
							<BaseSlider.Indicator className="h-full rounded-control bg-action" />
						)}
						<BaseSlider.Thumb
							aria-label={props.label}
							getAriaValueText={(_, value) => format(value)}
							className={cn(
								"block cursor-pointer rounded-control border-2 outline-offset-2 has-focus-visible:outline-2 has-focus-visible:outline-action data-disabled:cursor-default",
								isLane
									? cn("h-7 w-3.5 border-panel hover:border-text", props.handle)
									: "size-3.5 border-action bg-text hover:bg-action",
							)}
						/>
					</BaseSlider.Track>
				</BaseSlider.Control>
			</BaseSlider.Root>
		</CSPProvider>
	);
}
