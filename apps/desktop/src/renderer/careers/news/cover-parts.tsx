import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
	clubColours,
	crestGround,
	LIGHT,
	NIGHT,
} from "../../assets/club-colours";
import { TeamPhoto } from "../../assets/team-photo";
import {
	type CardKind,
	PersonPhoto,
	usePersonPhotos,
} from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { DrawnPlayer, FramedPlayer } from "../history/drawn-player";
import { Crest, DIM } from "./drawing-parts";
import { useCast } from "./news-data";

// What the pictures of the news are made of (plan 22; #2255). Places are parts
// of the picture, which is a container, so it fits any size of the window; the
// rest is in units of the design (`--u`, a pixel of it at 1366×768).

/** The background of a picture: the dark side of a club, where crests go. */
export const Zone = ({ colour }: { colour: string }) => (
	<span
		aria-hidden="true"
		className="absolute inset-0"
		style={{ background: colour }}
	/>
);

/** A slanted strip of the whole height; without a width, to the right edge. */
export const Slab = ({
	colour,
	left,
	width = 120,
}: {
	colour: string;
	left: number;
	width?: number;
}) => (
	<span
		aria-hidden="true"
		className="absolute -top-[1%] h-[102%] skew-x-[-11deg]"
		style={{ background: colour, left: `${left}%`, width: `${width}%` }}
	/>
);

const CORNER =
	"h-[clamp(calc(44*var(--u)),18cqh,calc(76*var(--u)))] w-[clamp(calc(48*var(--u)),20cqh,calc(84*var(--u)))]";
const BIG = "h-[42cqh] w-[clamp(calc(80*var(--u)),17cqw,calc(150*var(--u)))]";

/** A crest on something dark; one that needs a light background brings it. */
export const CellCrest = ({
	club,
	on = NIGHT,
	className,
}: {
	club: string;
	/** What is behind it. */
	on?: string;
	className: string;
}) => (
	<Crest
		club={club}
		className={cn(
			className,
			// Of a club without a logo, whose letter has no colour.
			crestGround(club, on) === LIGHT && "text-canvas",
			crestGround(club, on) !== on && "bg-[#e9edf8] p-[calc(5*var(--u))]",
		)}
	/>
);

/** The crest of a club on its zone, in a corner or large at one side. */
export const Emblem = ({
	club,
	side = "left",
	isBig = false,
	isDim = false,
	on = clubColours(club).zone,
}: {
	club: string;
	side?: "left" | "right";
	isBig?: boolean;
	/** Of the club that someone leaves. */
	isDim?: boolean;
	/** What is behind it, if not the zone of the club. */
	on?: string;
}) => (
	<span
		className={cn(
			"absolute z-1 flex",
			isBig ? "top-[29%]" : "top-[6%]",
			side === "right"
				? isBig
					? "right-[5%]"
					: "right-[3%]"
				: isBig
					? "left-[5%]"
					: "left-[3%]",
			isDim && DIM,
		)}
	>
		<CellCrest club={club} on={on} className={isBig ? BIG : CORNER} />
	</span>
);

/** Someone whole in a slot, in the jersey of `club`: `className` is the slot. */
export function Portrait({
	id,
	club,
	kind = "player",
	name,
	className,
}: {
	id: string;
	club: string | null | undefined;
	kind?: CardKind;
	/** Of someone the career does not know, as a manager. */
	name?: string | undefined;
	className: string;
}) {
	const { t } = useTranslation();
	const person = useCast().person(id, club);
	const handle = name ?? person.handle;
	return (
		<Tooltip content={handle}>
			<span className={cn("block", className)}>
				<PersonPhoto
					person={{ ...person, handle }}
					kind={kind}
					isWhole
					drawing={
						kind === "player" ? (
							<FramedPlayer
								id={id}
								label={t("draft.board.playerPortrait", { handle })}
								crest={
									person.team !== null && (
										<TeamCrest
											id={person.team}
											name={person.teamName}
											className="size-full"
										/>
									)
								}
								className="size-full"
							/>
						) : undefined
					}
					className="size-full"
				/>
			</span>
		</Tooltip>
	);
}

/** Five with someone in the middle, who is nearer. */
const NEAR = [0.86, 0.95, 1.08, 0.95, 0.86];

/** The five of a club, from left to right, with `best` in the middle. */
export function ClubFive({
	club,
	players,
	best,
	className,
}: {
	club: string;
	players: readonly string[];
	best?: string | undefined;
	className: string;
}) {
	const cast = useCast();
	const photoOf = usePersonPhotos();
	const others = players.filter((player) => player !== best);
	const middle = Math.floor(players.length / 2);
	const inOrder =
		best !== undefined && others.length < players.length
			? [...others.slice(0, middle), best, ...others.slice(middle)]
			: players;
	const people = inOrder.map((id, at) => {
		const name = cast.nameOf(id);
		return {
			...{ id, name, caption: name },
			near: inOrder.length === NEAR.length ? (NEAR[at] ?? 1) : 1,
			...photoOf(id),
			drawing: (
				<DrawnPlayer
					id={id}
					crest={
						<TeamCrest
							id={club}
							name={cast.teamName(club)}
							className="size-full"
						/>
					}
				/>
			),
		};
	});
	return (
		<TeamPhoto
			people={people}
			label={cast.teamName(club)}
			strip={0}
			className={className}
		/>
	);
}

/** On the dark, as what is told on no club's colour. */
export const Night = ({ children }: { children: ReactNode }) => (
	<>
		<Zone colour={NIGHT} />
		{children}
	</>
);
