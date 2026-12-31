import type { NewsFigure, NewsItem, Role } from "@rift-legends/contracts";
import { ratingText } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import {
	areAlike,
	clubColours,
	inTheDark,
	LIGHT,
	NIGHT,
} from "../../assets/club-colours";
import { ClubFive, Emblem, Night, Portrait, Slab, Zone } from "./cover-parts";
import { Crest, display } from "./drawing-parts";
import { useCast } from "./news-data";

// The covers with people (plan 22; #2255): the colour of their club behind
// them, and its crest on its dark side, never on its own colour.

/** What `Kind` of figure tells. */
export type FigureOf<Kind extends NewsFigure["kind"]> = Extract<
	NewsFigure,
	{ kind: Kind }
>;

/** The zone of a club that is next to another one's colour: always dark. */
const darkZone = (club: string) => {
	const { zone } = clubColours(club);
	return zone === LIGHT ? NIGHT : zone;
};

/** A club alone: its five on its colour, or on its shade if it goes badly. */
export function FiveCover({
	club,
	players,
	best,
	isLow = false,
}: {
	club: string;
	players: readonly string[];
	best?: string | undefined;
	isLow?: boolean;
}) {
	const { field, zone } = clubColours(club);
	return (
		<>
			<Zone colour={zone} />
			<Slab colour={field} left={21} {...(isLow && { width: 13 })} />
			{isLow ? (
				<Slab colour={inTheDark(field, 34)} left={35.6} />
			) : (
				<Slab colour={zone} left={88} width={1.8} />
			)}
			<Emblem club={club} />
			{players.length > 0 && (
				<ClubFive
					{...{ club, players, best }}
					className="absolute! inset-x-0 bottom-0 h-[80%]"
				/>
			)}
		</>
	);
}

export interface Side {
	readonly club: string;
	readonly player: string;
}

/** The winner on its colour, the other one, smaller and grey, on its dark. */
export function DuelCover({ winner, loser }: { winner: Side; loser: Side }) {
	return (
		<>
			<Zone colour={clubColours(winner.club).zone} />
			<Slab colour={clubColours(winner.club).field} left={15} width={46} />
			<Slab colour={darkZone(loser.club)} left={62.2} />
			<Emblem club={winner.club} />
			{/* Cut along the slant, so that no sleeve ends in a straight line. */}
			<span className="absolute inset-0 z-2 [clip-path:polygon(0_0,calc(61%+9.7cqh)_0,calc(61%-9.7cqh)_100%,0_100%)] pointer-events-none *:pointer-events-auto">
				<Portrait
					id={winner.player}
					club={winner.club}
					className="absolute bottom-0 left-[14%] h-[95%] w-[47%]"
				/>
			</span>
			<Portrait
				id={loser.player}
				club={loser.club}
				className="absolute bottom-0 left-[66%] h-[70%] w-[34%] brightness-[.92] grayscale"
			/>
			<Emblem club={loser.club} side="right" />
		</>
	);
}

/** Two clubs that have not met yet, both on their colour. */
export function EvenCover({ sides: [one, other] }: { sides: [Side, Side] }) {
	const { field } = clubColours(other.club);
	return (
		<>
			<Zone colour={darkZone(one.club)} />
			<Slab colour={clubColours(one.club).field} left={15} width={34} />
			<Slab
				colour={areAlike(one.club, other.club) ? inTheDark(field, 42) : field}
				left={51}
				width={35}
			/>
			<Emblem club={one.club} />
			<Portrait
				id={one.player}
				club={one.club}
				className="absolute bottom-0 left-[14%] h-[92%] w-[36%]"
			/>
			<Portrait
				id={other.player}
				club={other.club}
				className="absolute bottom-0 left-[50%] h-[92%] w-[36%]"
			/>
			<Emblem club={other.club} side="right" />
		</>
	);
}

/** Where whoever a cover is about stands. */
const ALONE = "absolute bottom-0 left-[26%] h-[94%] w-[48%]";

type NewsPerson = NewsItem["people"][number];
const kindOf = ({ kind }: NewsPerson) =>
	kind === "player" ? "player" : "staff";

/** From the club at the left to the one at the right, whose colour it has. */
export function MoveCover({
	who,
	from,
	to,
}: {
	who: NewsPerson | undefined;
	from: string | null;
	to: string | null;
}) {
	const isLeft = to === null;
	return (
		<>
			<Zone colour={from === null ? NIGHT : darkZone(from)} />
			{to !== null && (
				<>
					<Slab colour={clubColours(to).field} left={29} width={42} />
					<Slab colour={clubColours(to).zone} left={72.5} />
				</>
			)}
			{isLeft && from !== null && (
				<Slab
					colour={inTheDark(clubColours(from).field, 34)}
					left={29}
					width={42}
				/>
			)}
			{from !== null && <Emblem club={from} isBig isDim={!isLeft} />}
			{who && (
				<Portrait
					id={who.id}
					club={to ?? from}
					kind={kindOf(who)}
					className={cn(ALONE, isLeft && "grayscale")}
				/>
			)}
			{to !== null && <Emblem club={to} isBig side="right" />}
		</>
	);
}

/** Of the four steps of the popularity, how many each one has. */
const STEPS = [4, 3, 2, 1];

/** Someone on the colour of their club and, with `level`, how known they are. */
export function PersonCover({
	who,
	club,
	level,
}: {
	who: NewsPerson;
	club: string;
	level?: number | undefined;
}) {
	const { field, zone } = clubColours(club);
	return (
		<>
			<Zone colour={zone} />
			<Slab colour={field} left={29} width={42} />
			<Emblem club={club} isBig />
			<Portrait id={who.id} club={club} kind={kindOf(who)} className={ALONE} />
			{level !== undefined && (
				<span
					aria-hidden="true"
					className="absolute inset-y-[12%] right-[5%] grid gap-[calc(6*var(--u))]"
				>
					{STEPS.map((step) => (
						<i
							key={step}
							className={cn(
								"w-[calc(30*var(--u))] skew-x-[-11deg]",
								step <= level ? "bg-warn" : "bg-line",
							)}
						/>
					))}
				</span>
			)}
		</>
	);
}

/** A manager in their suit: who leaves has little left of the club's colour. */
export function BossCover({
	id,
	name,
	club,
	isOut,
	trust,
}: {
	id: string;
	name: string | undefined;
	club: string;
	isOut: boolean;
	/** What the board still trusts them, from 0 to 10,000. */
	trust?: number | undefined;
}) {
	const { t } = useTranslation();
	const { field, zone } = clubColours(club);
	const label = t("career.news.trust");
	return (
		<>
			<Zone colour={zone} />
			<Slab colour={field} left={29} width={isOut ? 13 : 42} />
			{isOut && <Slab colour={inTheDark(field, 30)} left={43.6} width={28} />}
			<Emblem club={club} isBig />
			<Portrait
				{...{ id, club, name }}
				kind="staff"
				className="absolute bottom-0 left-[26%] h-[92%] w-[48%]"
			/>
			{trust !== undefined && (
				<Tooltip content={label}>
					<span
						role="img"
						aria-label={label}
						className="absolute inset-y-[12%] right-[7%] flex w-[calc(34*var(--u))] skew-x-[-11deg] items-end bg-line"
					>
						<i
							className="w-full bg-bad"
							style={{ height: `${trust / 100}%` }}
						/>
					</span>
				</Tooltip>
			)}
		</>
	);
}

/** The best of a week or a year, each on the colour of the club they were in. */
export function BestCover({
	players,
	best,
}: {
	players: readonly {
		readonly player: string;
		readonly club: string;
		readonly role: Role;
		readonly rating?: number | undefined;
	}[];
	best: string | undefined;
}) {
	const { i18n } = useTranslation();
	const cast = useCast();
	return (
		<Night>
			<span className="absolute inset-x-0 bottom-0 h-[calc(34*var(--u))] bg-canvas" />
			<span className="absolute inset-y-0 inset-x-[calc(26*var(--u))] flex justify-center gap-[calc(6*var(--u))]">
				{players.map(({ player, club, rating }) => {
					const isBest = player === best;
					return (
						<span key={player} className="flex h-full w-1/5 min-w-0 flex-col">
							<span className="relative min-h-0 flex-1">
								<span
									aria-hidden="true"
									className={cn(
										"absolute inset-x-[calc(5*var(--u))] bottom-0 skew-x-[-11deg]",
										isBest ? "top-[4%]" : "top-[16%]",
									)}
									style={{ background: clubColours(club).field }}
								/>
								<Portrait
									id={player}
									club={club}
									className={cn(
										// Over the slab of the next one, which leans under them.
										"absolute inset-x-[-4%] bottom-0 z-1",
										isBest ? "h-[88%]" : "h-[76%]",
									)}
								/>
							</span>
							<span
								className={cn(
									"relative flex h-[calc(34*var(--u))] shrink-0 items-center justify-center gap-[calc(7*var(--u))] whitespace-nowrap",
									isBest && "text-warn",
								)}
							>
								<Crest
									club={club}
									className="h-[calc(19*var(--u))] w-[calc(22*var(--u))]"
								/>
								{rating === undefined ? (
									<b className="min-w-0 truncate font-semibold [font-size:calc(14*var(--u))]">
										{cast.nameOf(player)}
									</b>
								) : (
									<b className={cn("[font-size:calc(17*var(--u))]", display)}>
										{ratingText(rating, i18n.language)}
									</b>
								)}
							</span>
						</span>
					);
				})}
			</span>
		</Night>
	);
}
