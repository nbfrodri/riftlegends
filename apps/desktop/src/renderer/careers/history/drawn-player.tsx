import type { PhotoHead } from "@rift-legends/contracts/real-photos";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { framing } from "../../assets/photo-framing";

// Someone without a photo among the ones who have it (#1723), drawn like them:
// the head as large and the shoulders under the chin, so that they stand level.

const HAIR = [
	"M101 150C88 92 104 36 170 34c66 0 86 54 70 116-3-16-7-28-15-38-32 0-66-8-88-28-6 20-20 34-28 42-4 8-6 16-8 24z",
	"M101 152C84 96 104 34 172 34c64 0 86 58 68 118-3-14-6-24-11-32-14-16-34-26-58-28-26 2-48 12-60 28-5 8-8 18-10 32z",
	"M100 156C84 98 100 40 152 34c62-6 104 44 88 122-3-18-6-34-14-46-28 4-58-4-78-20-8 18-22 28-34 34-8 8-11 18-14 32z",
];

/** The same person has always the same hair. */
const hairOf = (id: string) =>
	HAIR[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3];

/** The head in the drawing, and all of it that shows as a photo would. */
const HEAD = { left: 93, top: 34, width: 154, height: 214 };
const WHOLE = { left: -30, top: 22, width: 400, height: 362 };

/** The drawing measured as a photo is, for the frame of the photos. */
const MEASURED: PhotoHead = {
	image: [WHOLE.width, WHOLE.height],
	box: [HEAD.left - WHOLE.left, HEAD.top - WHOLE.top, HEAD.width, HEAD.height],
	end: WHOLE.height,
};

const viewBox = ({ left, top, width, height }: typeof HEAD) =>
	`${left} ${top} ${width} ${height}`;

interface Drawn {
	/** Of the person, who always looks the same. */
	readonly id: string;
	/** Of the club, on the chest; it fills its place. */
	readonly crest: ReactNode;
}

/** In a `TeamPhoto`: its box is the head, and the shoulders go on out of it. */
export const DrawnPlayer = (drawn: Drawn) => (
	<svg
		viewBox={viewBox(HEAD)}
		aria-hidden="true"
		className="absolute size-full overflow-visible"
	>
		<Player {...drawn} />
	</svg>
);

/** In a slot of any shape, framed on the head as `FramedPhoto` does. */
export const FramedPlayer = ({
	label,
	className,
	...drawn
}: Drawn & {
	label: string;
	/** The slot: its size and its place. */
	className?: string | undefined;
}) => (
	<span
		data-slot="photo"
		className={cn(
			"relative block overflow-hidden [container-type:size]",
			className,
		)}
	>
		<svg
			viewBox={viewBox(WHOLE)}
			role="img"
			aria-label={label}
			className="absolute max-w-none"
			style={framing(MEASURED)}
		>
			<Player {...drawn} />
		</svg>
	</span>
);

function Player({ id: person, crest }: Drawn) {
	const id = useId();
	return (
		<>
			<defs>
				<linearGradient id={`${id}skin`}>
					<stop offset="0" stopColor="#626b85" />
					<stop offset=".5" stopColor="#75809b" />
					<stop offset="1" stopColor="#545d77" />
				</linearGradient>
				<linearGradient id={`${id}jersey`}>
					<stop offset="0" stopColor="#2b3653" />
					<stop offset=".45" stopColor="#465479" />
					<stop offset="1" stopColor="#27314c" />
				</linearGradient>
			</defs>
			<path d="M136 190h68v66l-34 32-34-32z" fill="#4b546d" />
			<path
				d="M134 244C118 270 62 282 24 306-6 326-24 354-30 384h400c-6-30-24-58-54-78-38-24-94-36-110-62l-36 40z"
				fill={`url(#${id}jersey)`}
			/>
			<path d="M134 238l36 44 36-44 14 9-50 60-50-60z" fill="#dfe5f3" />
			<rect x="92" y="134" width="156" height="38" rx="16" fill="#5a637d" />
			<path
				d="M170 56c46 0 70 32 68 82-2 62-30 110-68 110s-66-48-68-110c-2-50 22-82 68-82z"
				fill={`url(#${id}skin)`}
			/>
			<path d={hairOf(person)} fill="#485270" />
			<foreignObject x="194" y="294" width="62" height="48">
				{crest}
			</foreignObject>
		</>
	);
}
