import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	type CardKind,
	type CardPerson,
	PersonPhoto,
} from "../database/card/person-photo";

// The photo of a person in a small box (plan 17, G1 and V1). Their name is
// always next to it or in the label of its button, so it is decoration.

interface PictureProps {
	person: CardPerson;
	kind?: CardKind;
	className?: string;
}

/** Head and shoulders, without the empty top of the photo. */
export const PersonCut = ({
	person,
	kind = "player",
	className,
}: PictureProps) => (
	<span
		aria-hidden="true"
		className={cn("block shrink-0 overflow-hidden bg-surface", className)}
	>
		<PersonPhoto
			person={person}
			kind={kind}
			className="relative top-[-9%] left-[-22%] h-[122%] w-[144%] max-w-none"
		/>
	</span>
);

/** The whole width of the photo, which the sides never cut. */
export const PersonBust = ({
	person,
	kind = "player",
	className,
}: PictureProps) => (
	<span
		aria-hidden="true"
		className={cn("relative block overflow-hidden", className)}
	>
		<PersonPhoto
			person={person}
			kind={kind}
			className="absolute top-[-15%] left-1/2 h-[120%] w-auto max-w-none -translate-x-1/2"
		/>
	</span>
);
