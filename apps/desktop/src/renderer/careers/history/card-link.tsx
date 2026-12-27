import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	createContext,
	type HTMLAttributes,
	type ReactNode,
	type Ref,
	use,
} from "react";
import { ClubCrest, NamedClubCrest } from "./club-crest";
import type { PastClub } from "./history-view";

// Whoever the history shows opens their card, and a club its page (plan 27,
// U2), looking the same as who is no longer in the career, who opens nothing.

type CardKind = "player" | "staff" | "club";
/** `trigger` gets the focus back when the card closes. */
type OpenCard = (trigger: HTMLElement | null) => void;
/** Nothing for who is not in the content of the career. */
export type Cards = (kind: CardKind, id: string) => OpenCard | undefined;

const CardsContext = createContext<Cards>(() => undefined);

export const CardsProvider = ({
	cards,
	children,
}: {
	cards: Cards;
	children: ReactNode;
}) => <CardsContext value={cards}>{children}</CardsContext>;

export const useCards = () => use(CardsContext);

interface CardOf {
	kind: CardKind;
	/** Of the person or the club. */
	of: string;
}

/** The name of someone, or all that shows them, which opens their card. */
export function CardLink({
	kind,
	of,
	className,
	...rest
}: CardOf & HTMLAttributes<HTMLElement> & { ref?: Ref<never> }) {
	const open = useCards()(kind, of);
	if (!open) return <span {...rest} className={className} />;
	return (
		<button
			{...rest}
			type="button"
			onClick={(event) => open(event.currentTarget)}
			className={cn(
				"press cursor-pointer hover:bg-line focus-visible:outline-2 focus-visible:outline-action",
				className,
			)}
		/>
	);
}

/**
 * The photo of someone whose name is a `CardLink` with the id `name`: only for
 * the mouse, since the name does the same.
 */
export function CardPhoto({
	kind,
	of,
	name,
	className,
	children,
}: CardOf & { name: string; className: string; children: ReactNode }) {
	const open = useCards()(kind, of);
	if (!open)
		return (
			<span aria-hidden="true" className={className}>
				{children}
			</span>
		);
	return (
		<button
			type="button"
			data-slot="photo"
			aria-hidden="true"
			tabIndex={-1}
			onClick={() => open(document.getElementById(name))}
			className={cn("press cursor-pointer hover:bg-line", className)}
		>
			{children}
		</button>
	);
}

/** The crest alone, which says `name` or whose it is. */
export function ClubLink({
	club,
	name = club.name,
	className,
}: {
	club: PastClub;
	name?: string;
	className: string;
}) {
	if (!useCards()("club", club.id))
		return <NamedClubCrest club={club} name={name} className={className} />;
	return (
		<Tooltip content={name}>
			<CardLink
				kind="club"
				of={club.id}
				aria-label={name}
				className="-m-1 inline-flex shrink-0 items-center rounded-control p-1 align-middle"
			>
				<ClubCrest club={club} className={className} />
			</CardLink>
		</Tooltip>
	);
}
