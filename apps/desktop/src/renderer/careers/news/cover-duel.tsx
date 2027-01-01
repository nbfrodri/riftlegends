import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	areAlike,
	clubColours,
	darkZone,
	inTheDark,
	NIGHT,
} from "../../assets/club-colours";
import { Emblem, Portrait, Slab, Zone } from "./cover-parts";
import { ALONE, kindOf, type NewsPerson } from "./cover-people";
import type { Side } from "./news-people";

// The covers with people of two clubs (plan 22; #2255), each on the colour of
// theirs and with its crest on its own dark side.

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
			<Emblem club={loser.club} side="right" on={darkZone(loser.club)} />
		</>
	);
}

/** Two clubs that have not met yet, both on their colour. */
export function EvenCover({ sides: [one, other] }: { sides: [Side, Side] }) {
	const { field } = clubColours(other.club);
	return (
		<>
			<Zone colour={darkZone(one.club)} />
			<Slab colour={clubColours(one.club).field} left={13} width={34} />
			<Slab
				colour={areAlike(one.club, other.club) ? inTheDark(field, 42) : field}
				left={49}
				width={34}
			/>
			<Slab colour={darkZone(other.club)} left={84.4} />
			<Emblem club={one.club} on={darkZone(one.club)} />
			<Portrait
				id={one.player}
				club={one.club}
				className="absolute bottom-0 left-[12%] h-[92%] w-[36%]"
			/>
			<Portrait
				id={other.player}
				club={other.club}
				className="absolute bottom-0 left-[48%] h-[92%] w-[36%]"
			/>
			<Emblem club={other.club} side="right" on={darkZone(other.club)} />
		</>
	);
}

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
			{from !== null && (
				<Emblem club={from} isBig isDim={!isLeft} on={darkZone(from)} />
			)}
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
