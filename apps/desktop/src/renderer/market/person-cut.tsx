import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	type CardKind,
	type CardPerson,
	PersonPhoto,
} from "../database/card/person-photo";

// The photo of a person in a small box (plan 17, G1 and V1). Their name is
// always next to it or in the label of its button, so it is decoration.

export const PersonCut = ({
	person,
	kind = "player",
	className,
}: {
	person: CardPerson;
	kind?: CardKind;
	className?: string;
}) => (
	<span
		aria-hidden="true"
		className={cn("block shrink-0 overflow-hidden bg-surface", className)}
	>
		<PersonPhoto person={person} kind={kind} className="size-full" />
	</span>
);
