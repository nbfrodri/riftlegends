import { findLit, type Lit } from "./lit";
import { Drawing, type DrawingProps } from "./wheel-drawing";
import { useReading, WheelReading, type WordsProps } from "./wheel-reading";
import { WheelSlider } from "./wheel-slider";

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
	const read = useReading(props);
	const items = groups.flatMap((group) => group.items);
	return (
		<div className="relative size-full">
			<WheelSlider
				label={label}
				count={items.length}
				textAt={(index) => {
					const item = items[index];
					return item && read.item(item);
				}}
				lit={lit !== null}
				onLight={(index) => {
					const item = index === null ? undefined : items[index];
					onLight(item ? { key: item.key, by: "wheel" } : null);
				}}
			/>
			<Drawing {...props} found={findLit(groups, lit)} />
			<WheelReading {...props} />
		</div>
	);
}
