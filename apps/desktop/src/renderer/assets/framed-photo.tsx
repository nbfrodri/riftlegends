import { cn } from "@rift-legends/ui-kit/lib/utils";
import { headIn } from "../../shared/photo-head";
import { framing } from "./photo-framing";

/** The slot itself: what is in it sizes itself with its container units. */
export const FRAME = "relative block overflow-hidden [container-type:size]";

/**
 * The photo of a person in a slot of any shape, framed on their head. Without
 * its measurements the photo shows whole, so it never cuts one.
 */
export function FramedPhoto({
	src,
	label,
	className,
	onError,
}: {
	src: string;
	label: string;
	/** The slot: its size and its place. */
	className?: string | undefined;
	onError: () => void;
}) {
	const head = headIn(src);
	return (
		<span data-slot="photo" className={cn(FRAME, className)}>
			<img
				src={src}
				alt={label}
				onError={onError}
				className={
					head
						? "absolute max-w-none"
						: "size-full object-contain object-bottom"
				}
				style={head && framing(head)}
			/>
		</span>
	);
}
