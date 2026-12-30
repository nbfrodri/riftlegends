import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	type CardKind,
	type CardPerson,
	PersonPhoto,
} from "../../database/card/person-photo";
import { NamedCrest } from "../../draft/team-crest";
import { useCast } from "./news-data";

// What the news, the mail and the decisions draw with (#2044): logos that tell
// their name in the tooltip, people and shares.

// After any size in `cn`, which would take its line height away.
export const display =
	"font-bold font-display leading-none tracking-[-0.03em] whitespace-nowrap";

/** Out or left behind: grey, and light enough to be told on the dark. */
export const DIM =
	"opacity-65 [filter:grayscale(1)_contrast(.6)_brightness(1.7)]";

export const Crest = ({
	club,
	className,
}: {
	club: string;
	className: string;
}) => (
	<NamedCrest id={club} name={useCast().teamName(club)} className={className} />
);

export function Person({
	person,
	kind,
	isWhole = true,
	className,
}: {
	person: CardPerson;
	kind: CardKind;
	/** Who has no photo is drawn whole, or as tall as the slot. */
	isWhole?: boolean;
	className: string;
}) {
	return (
		<Tooltip content={person.handle}>
			<span className={cn("absolute bottom-0", className)}>
				<PersonPhoto
					person={person}
					kind={kind}
					isWhole={isWhole}
					className="size-full"
				/>
			</span>
		</Tooltip>
	);
}

/** A share of a whole, from 0 to 10,000. */
export const Share = ({
	value,
	fill,
	className,
}: {
	value: number;
	fill: string;
	className: string;
}) => (
	<span aria-hidden="true" className={cn("block bg-canvas", className)}>
		<i
			className={cn("block h-full", fill)}
			style={{ width: `${value / 100}%` }}
		/>
	</span>
);
