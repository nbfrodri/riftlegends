import type { NewsFigure, NewsItem } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
	type CardKind,
	type CardPerson,
	PersonPhoto,
	usePersonPhoto,
} from "../../database/card/person-photo";
import { NamedCrest } from "../../draft/team-crest";
import { useCast } from "./news-data";

// What every drawing of the news is made of (#2044): logos that tell their
// name in the tooltip, and figures on a dark plate. Sizes are parts of the
// drawing, which is a container, so the same one fits any window.

/** An item to draw, with its figure of one kind. */
export interface Drawn<Kind extends NewsFigure["kind"] = NewsFigure["kind"]> {
	readonly item: NewsItem;
	readonly figure: Extract<NewsFigure, { kind: Kind }>;
	readonly isLarge: boolean;
}

// After any size in `cn`, which would take its line height away.
export const display =
	"font-bold font-display leading-none tracking-[-0.03em] whitespace-nowrap";

export const Crest = ({
	club,
	className,
}: {
	club: string;
	className: string;
}) => (
	<NamedCrest id={club} name={useCast().teamName(club)} className={className} />
);

/** Where a crest would be, of someone who has no club. */
export function NoClub({ className }: { className: string }) {
	const { t } = useTranslation();
	const label = t("status.freeAgent");
	return (
		<Tooltip content={label}>
			<span
				role="img"
				aria-label={label}
				className={cn(
					"block shrink-0 border-2 border-muted/60 border-dashed",
					className,
				)}
			/>
		</Tooltip>
	);
}

/** Who has no photo is drawn whole, crest included, in any slot. */
const DRAWN = "mx-auto block aspect-[340/420] h-full max-w-full";

export function Person({
	person,
	kind,
	className,
}: {
	person: CardPerson;
	kind: CardKind;
	className: string;
}) {
	const { src } = usePersonPhoto(person.id);
	return (
		<Tooltip content={person.handle}>
			<span className={cn("absolute bottom-0", className)}>
				<PersonPhoto
					person={person}
					kind={kind}
					className={src ? "size-full" : DRAWN}
				/>
			</span>
		</Tooltip>
	);
}

/** At the foot of the drawing, in the middle. */
export const Plate = ({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) => (
	<span className="absolute inset-x-0 bottom-0 flex justify-center">
		<span className={cn("flex items-center bg-canvas", className)}>
			{children}
		</span>
	</span>
);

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
