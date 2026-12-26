import { useId } from "react";
import { TeamCrest } from "../../draft/team-crest";
import type { PastClub, PastPerson } from "./history-view";

// Someone without a photo among the ones who have it (#1723): the svg's box is
// the head, as `TeamPhoto` asks, and the shoulders go on out of it.

const HAIR = [
	"M101 150C88 92 104 36 170 34c66 0 86 54 70 116-3-16-7-28-15-38-32 0-66-8-88-28-6 20-20 34-28 42-4 8-6 16-8 24z",
	"M101 152C84 96 104 34 172 34c64 0 86 58 68 118-3-14-6-24-11-32-14-16-34-26-58-28-26 2-48 12-60 28-5 8-8 18-10 32z",
	"M100 156C84 98 100 40 152 34c62-6 104 44 88 122-3-18-6-34-14-46-28 4-58-4-78-20-8 18-22 28-34 34-8 8-11 18-14 32z",
];

/** The same person has always the same hair. */
const hairOf = (id: string) =>
	HAIR[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3];

export function DrawnPlayer({
	person,
	club,
}: {
	person: PastPerson;
	club: PastClub;
}) {
	const id = useId();
	return (
		<svg
			viewBox="93 34 154 214"
			aria-hidden="true"
			className="absolute size-full overflow-visible"
		>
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
			<path d={hairOf(person.id)} fill="#485270" />
			<foreignObject x="194" y="294" width="62" height="48">
				<TeamCrest id={club.id} name={club.name} className="size-full" />
			</foreignObject>
		</svg>
	);
}
