import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlayerPhotoSrc } from "../../assets";
import { FRAME, FramedPhoto } from "../../assets/framed-photo";
import { DRAWING, drawingFrame } from "../../assets/photo-framing";
import { useDraftContent } from "../../draft/session";
import { TeamCrest } from "../../draft/team-crest";
import type { DatabasePlayer } from "../database-filters";
import type { Member } from "../staff-table";

// The photo of a person in the cards (#2002), and what stands for it.

/** Whose card it is: a player or someone of the staff. */
export type CardKind = "player" | "staff";
export type CardPerson = Pick<
	DatabasePlayer | Member,
	"id" | "handle" | "team" | "teamName"
>;

/** The photo's source, `undefined` without one or once it has failed. */
export function usePersonPhoto(id: string) {
	const photo = usePlayerPhotoSrc(id);
	const content = useDraftContent();
	const [failed, setFailed] = useState<string>();
	const shown = content === "real" && photo && photo !== failed;
	return {
		src: shown ? photo : undefined,
		onError: () => setFailed(photo ?? undefined),
	};
}

/** The cut-out photo, or a figure drawn like one; `className` is its slot. */
export function PersonPhoto({
	person,
	kind,
	className,
}: {
	person: CardPerson;
	kind: CardKind;
	className?: string;
}) {
	const { t } = useTranslation();
	const { src, onError } = usePersonPhoto(person.id);
	const label = t("draft.board.playerPortrait", { handle: person.handle });
	if (!src)
		return (
			<Silhouette
				person={person}
				kind={kind}
				label={label}
				className={className}
			/>
		);
	return (
		<FramedPhoto
			src={src}
			label={label}
			onError={onError}
			className={className}
		/>
	);
}

/** The crest of their club; of a free agent, one drawn from their name. */
export const PersonCrest = ({
	person,
	className,
}: {
	person: CardPerson;
	className: string;
}) => (
	<TeamCrest
		id={person.team ?? person.id}
		name={person.teamName || person.handle}
		className={className}
	/>
);

/**
 * His photo, to fill a small box, or his club's crest where a
 * figure would not fit.
 */
export function PersonFace({
	person,
	kind,
}: {
	person: CardPerson;
	kind: CardKind;
}) {
	const { src } = usePersonPhoto(person.id);
	return src ? (
		<PersonPhoto
			person={person}
			kind={kind}
			className="absolute inset-0 size-full"
		/>
	) : (
		<PersonCrest person={person} className="h-[62%] w-[72%]" />
	);
}

const SKIN = "color-mix(in srgb, var(--color-line) 78%, var(--color-muted))";
/** Where the club goes: on the chest of a jersey, on the lapel of a suit. */
const CREST = {
	player: { x: 128, y: 278, size: 84 },
	staff: { x: 222, y: 300, size: 58 },
};

/** A player in the jersey of their club; someone of the staff in a suit. */
function Silhouette({
	person,
	kind,
	label,
	className,
}: {
	person: CardPerson;
	kind: CardKind;
	label: string;
	className?: string | undefined;
}) {
	const { x, y, size } = CREST[kind];
	return (
		<span data-slot="photo" className={cn(FRAME, className)}>
			<svg
				role="img"
				aria-label={label}
				viewBox={`0 0 ${DRAWING.width} ${DRAWING.height}`}
				className="absolute max-w-none"
				style={drawingFrame()}
			>
				<g fill={SKIN}>
					<path d="M143 170h54v84l-27 30-27-30z" />
					<path
						d="M143 184c9 11 18 15 27 15s18-4 27-15v18c-9 12-18 17-27 17s-18-5-27-17z"
						fill="var(--color-line)"
					/>
					<rect x="108" y="112" width="124" height="30" rx="13" />
					<path d="M170 52c37 0 56 26 55 63-1 46-25 80-55 80s-54-34-55-80c-1-37 18-63 55-63z" />
				</g>
				<path
					d="M137 226c-8 14-30 22-62 31-41 12-62 36-69 78L-14 440h368l-20-105c-7-42-28-66-69-78-32-9-54-17-62-31l-33 38z"
					fill="var(--color-line)"
				/>
				{kind === "staff" ? (
					<Suit />
				) : (
					<path
						d="M137 226l33 38 33-38 13 8-46 52-46-52z"
						fill="var(--color-canvas)"
						fillOpacity="0.6"
					/>
				)}
				<foreignObject x={x} y={y} width={size} height={size}>
					<PersonCrest person={person} className="size-full" />
				</foreignObject>
			</svg>
		</span>
	);
}

const Suit = () => (
	<>
		<path
			d="M137 226l33 38 33-38 12 14-45 180-45-180z"
			fill="var(--color-muted)"
		/>
		<path
			d="M160 268h20l-4 18 12 80-18 24-18-24 12-80z"
			fill="var(--color-canvas)"
		/>
		<path
			d="M133 230l-26 22 10 46-14 12 67 110 67-110-14-12 10-46-26-22-37 172z"
			fill="var(--color-canvas)"
			fillOpacity="0.55"
		/>
	</>
);
