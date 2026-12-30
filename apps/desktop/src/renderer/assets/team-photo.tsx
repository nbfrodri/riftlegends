import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { CSSProperties, ReactNode } from "react";
import { headIn } from "../../shared/photo-head";
import { useSize } from "../use-size";
import { softEdges } from "./photo-framing";
import { outline, type Standing, standing } from "./team-framing";

export interface TeamPhotoPerson {
	readonly id: string;
	readonly src: string | undefined;
	/** Their size to the others': who is nearer is in front. */
	readonly near: number;
	readonly onError: () => void;
	/** Pressing the photo; the keyboard has the caption, which does the same. */
	readonly onOpen?: (() => void) | undefined;
	/** Stands for them without a photo: its box is that of the head. */
	readonly drawing: ReactNode;
	/** Under them, on the strip. */
	readonly caption: ReactNode;
	/** In a tooltip over them, where there is no strip to read it. */
	readonly name?: string | undefined;
}

/** Before it is measured, as at 1280×720. */
const DRAWN = { width: 626, height: 330 };
/** Of the photo's width, in percent: the outline already rounds its sides. */
const SIDE = 1.5;

const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

/**
 * Up to five people as a photo of their team, from left to right, with their
 * names under them. Nobody covers the head of another (`standing`).
 */
export function TeamPhoto({
	people,
	label,
	strip,
	className,
}: {
	people: readonly TeamPhotoPerson[];
	/** Names the list of who they are. */
	label: string;
	/** The height of the names' strip, in pixels; 0, only for readers. */
	strip: number;
	/** The slot: its size and its place. */
	className?: string | undefined;
}) {
	const { ref, width, height } = useSize();
	const mates = people.map((person) => ({
		...person,
		head: person.src ? headIn(person.src) : undefined,
	}));
	const places = standing(mates, [
		width || DRAWN.width,
		(height || DRAWN.height) - strip,
	]);
	const middle = ({ left, head }: Standing) => left + head[0] / 2;
	const shown = mates.flatMap((mate, at) => {
		const place = places[at];
		return place ? [{ mate, place }] : [];
	});
	return (
		// Isolated: its layers are its own, never over the rest of the app.
		<div
			ref={ref}
			data-slot="team-photo"
			className={cn("relative isolate overflow-hidden", className)}
		>
			{shown.map(({ mate, place }) => (
				<Slot
					key={mate.id}
					name={mate.name}
					onOpen={mate.onOpen}
					style={{
						zIndex: Math.round(mate.near * 100),
						left: place.left,
						bottom: strip + place.chin,
						width: place.head[0],
						height: place.head[1],
						filter: `drop-shadow(0 0 10px rgb(0 0 0 / 0.38)) brightness(calc(${0.82 + 0.18 * Math.min(1, mate.near)} * var(--lit, 1)))`,
					}}
				>
					{mate.src && mate.head ? (
						<img
							src={mate.src}
							alt=""
							onError={mate.onError}
							className="absolute max-w-none"
							style={photoStyle(mate.head, place)}
						/>
					) : (
						mate.drawing
					)}
				</Slot>
			))}
			<ul
				aria-label={label}
				className={cn(
					strip > 0
						? "absolute inset-x-0 bottom-0 z-[200] bg-canvas"
						: "sr-only",
				)}
				style={strip > 0 ? { height: strip } : undefined}
			>
				{shown.map(({ mate, place }) => (
					<li
						key={mate.id}
						className="absolute h-full -translate-x-1/2 whitespace-nowrap"
						style={{ left: middle(place) }}
					>
						{mate.caption}
					</li>
				))}
			</ul>
		</div>
	);
}

/** The place of someone, which lights up when it can be pressed. */
function Slot({
	name,
	onOpen,
	...rest
}: {
	name: string | undefined;
	onOpen: (() => void) | undefined;
	style: CSSProperties;
	children: ReactNode;
}) {
	const slot = { ...rest, "data-slot": "mate", "aria-hidden": true } as const;
	if (!onOpen)
		return (
			<Tooltip content={name} disabled={name === undefined}>
				<span {...slot} className="absolute" />
			</Tooltip>
		);
	return (
		<button
			{...slot}
			type="button"
			tabIndex={-1}
			onClick={onOpen}
			className="press absolute cursor-pointer hover:[--lit:1.12]"
		/>
	);
}

/** The whole photo around the box of its head. */
function photoStyle(
	measured: NonNullable<ReturnType<typeof headIn>>,
	{ head: [, tall], chin }: Standing,
): CSSProperties {
	const { image, box } = measured;
	const [x, y, width, height] = box;
	return {
		width: percent(image[0], width),
		height: percent(image[1], height),
		left: percent(-x, width),
		top: percent(-y, height),
		clipPath: outline(measured, tall, ((y + height) / height) * tall + chin),
		...softEdges(measured, SIDE),
	};
}
