import { type KeyboardEvent, useState } from "react";
import { useTranslation } from "react-i18next";

// The keyboard of a wheel (#2002): a slider under the drawing, one stop that
// moves with the arrow keys. The drawing goes after it, for its focus outline.

interface WheelSliderProps {
	/** What the wheel is of. */
	label: string;
	count: number;
	/** What is said of each place. */
	textAt: (index: number) => string | undefined;
	/** Whether anything is lit, by the mouse or by the keys. */
	lit: boolean;
	onLight: (index: number | null) => void;
}

export function WheelSlider({
	label,
	count,
	textAt,
	lit,
	onLight,
}: WheelSliderProps) {
	const { t } = useTranslation();
	// Its own place, whatever the mouse lights or puts out.
	const [place, setPlace] = useState(0);
	const last = count - 1;
	const index = Math.min(place, last);
	const lightAt = (next: number) => {
		const at = (next + count) % count;
		if (Number.isNaN(at)) return;
		setPlace(at);
		onLight(at);
	};
	return (
		<input
			type="range"
			min={0}
			max={last}
			value={index}
			onChange={(event) => lightAt(event.target.valueAsNumber)}
			onKeyDown={(event) =>
				steer(event, { index, last, lit, lightAt, putOut: () => onLight(null) })
			}
			onFocus={() => lightAt(index)}
			onBlur={() => onLight(null)}
			aria-label={label}
			aria-valuetext={textAt(index)}
			aria-description={t("card.wheel.keys")}
			className="peer sr-only"
		/>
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
		putOut,
	}: {
		index: number;
		last: number;
		lit: boolean;
		lightAt: (index: number) => void;
		putOut: () => void;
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
	else if (event.key === "Escape" && lit) putOut();
	else return;
	event.preventDefault();
	event.stopPropagation();
}
