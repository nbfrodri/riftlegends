import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { type GroupArc, RING, ringTextPath, slicePath } from "./wheel-geometry";

// What every wheel of the cards is drawn on (#2002, #1885): its box, its hub
// and the ring with the names. The screen reader has it in words instead.

export const FADE =
	"transition-opacity duration-[120ms] ease-out motion-reduce:transition-none";

export function WheelFrame({
	box,
	hubRadius,
	hub,
	onLeave,
	children,
}: {
	box: string;
	hubRadius: number;
	hub: ReactNode;
	onLeave: () => void;
	children: ReactNode;
}) {
	return (
		<svg
			viewBox={box}
			aria-hidden="true"
			className="size-full select-none peer-focus-visible:outline-2 peer-focus-visible:outline-action"
		>
			<g onPointerLeave={onLeave}>
				{/* Between two wedges is still the wheel, so nothing flickers. */}
				<circle r={RING.outer} fill="transparent" />
				{children}
				<foreignObject
					x={-hubRadius}
					y={-hubRadius}
					width={2 * hubRadius}
					height={2 * hubRadius}
				>
					<div
						data-slot="hub"
						className="grid size-full place-content-center justify-items-center"
					>
						{hub}
					</div>
				</foreignObject>
			</g>
		</svg>
	);
}

/** A stretch of the ring with its name written along it. */
export function RingBand({
	arc,
	band,
	text,
	children,
}: {
	arc: GroupArc;
	/** The classes of the ring and of the name. */
	band: string;
	text: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<>
			<path
				d={slicePath(arc, RING.outer, { inner: RING.inner })}
				className={band}
			/>
			<path id={id} fill="none" d={ringTextPath(arc)} />
			<text className={cn("fill-text", text)} textAnchor="middle">
				<textPath href={`#${id}`} startOffset="50%">
					{children}
				</textPath>
			</text>
		</>
	);
}
