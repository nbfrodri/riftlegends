import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { findLit, type Lit, type OnLight } from "./lit";
import { Drawing, type DrawingProps } from "./wheel-drawing";
import { useReading, WheelReading, type WordsProps } from "./wheel-reading";

// The wheel of the cards (#2002): a wedge for each attribute or stat, by
// groups. Whatever is under the mouse or the arrow keys lights up and its
// figure takes the hub; its detail goes wherever the view has room for it,
// never over the wheel.

interface WheelProps extends DrawingProps, WordsProps {
	/** What the wheel is of. */
	label: string;
	lit: Lit | null;
}

export function Wheel(props: WheelProps) {
	const { groups, label, lit, onLight } = props;
	const { t } = useTranslation();
	const read = useReading(props);
	const items = groups.flatMap((group) => group.items);
	const found = findLit(groups, lit);
	// Its own place, whatever the mouse lights or puts out.
	const [place, setPlace] = useState(0);
	const index = Math.min(place, items.length - 1);
	const lightAt = (next: number) => {
		const at = (next + items.length) % items.length;
		const item = items[at];
		if (!item) return;
		setPlace(at);
		onLight({ key: item.key, by: "wheel" });
	};
	const current = items[index];
	return (
		<div className="relative size-full">
			{/* A slider under the drawing: one stop, moved with the arrow keys. */}
			<input
				type="range"
				min={0}
				max={items.length - 1}
				value={index}
				onChange={(event) => lightAt(event.target.valueAsNumber)}
				onKeyDown={(event) =>
					steer(event, { index, last: items.length - 1, lit, lightAt, onLight })
				}
				onFocus={() => lightAt(index)}
				onBlur={() => onLight(null)}
				aria-label={label}
				aria-valuetext={current && read.item(current)}
				aria-description={t("card.wheel.keys")}
				className="peer sr-only"
			/>
			<Drawing {...props} found={found} />
			<WheelReading {...props} />
		</div>
	);
}

/** Moves along the wheel; Escape puts it out before it closes the card. */
function steer(
	event: KeyboardEvent,
	{
		index,
		last,
		lit,
		lightAt,
		onLight,
	}: {
		index: number;
		last: number;
		lit: Lit | null;
		lightAt: (index: number) => void;
		onLight: OnLight;
	},
) {
	const to = {
		ArrowRight: index + 1,
		ArrowDown: index + 1,
		ArrowLeft: index - 1,
		ArrowUp: index - 1,
		Home: 0,
		End: last,
	}[event.key];
	if (to !== undefined) lightAt(to);
	else if (event.key === "Escape" && lit) onLight(null);
	else return;
	event.preventDefault();
	event.stopPropagation();
}
