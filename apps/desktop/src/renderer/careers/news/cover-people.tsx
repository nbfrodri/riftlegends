import type { NewsItem, Role } from "@rift-legends/contracts";
import { ratingText } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { clubColours, inTheDark } from "../../assets/club-colours";
import {
	CellCrest,
	ClubFive,
	Emblem,
	Night,
	Portrait,
	Slab,
	Zone,
} from "./cover-parts";
import { display } from "./drawing-parts";
import { useCast } from "./news-data";
import { LEVELS } from "./news-people";

// The covers with people (plan 22; #2255): the colour of their club behind
// them, and its crest on its dark side, never on its own colour.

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
	if (!players.length)
		return (
			<>
				<Zone colour={zone} />
				<Slab colour={field} left={17} width={13} />
				<Slab colour={field} left={70} width={13} />
				<CellCrest
					club={club}
					on={zone}
					className="absolute inset-0 m-auto h-[58cqh] w-[34cqw]"
				/>
			</>
		);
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
			<ClubFive
				{...{ club, players, best }}
				className="absolute! inset-x-0 bottom-0 h-[80%]"
			/>
		</>
	);
}

/** Where whoever a cover is about stands. */
export const ALONE = "absolute bottom-0 left-[26%] h-[94%] w-[48%]";

export type NewsPerson = NewsItem["people"][number];
export const kindOf = ({ kind }: NewsPerson) =>
	kind === "player" ? "player" : "staff";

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
					{LEVELS.map((step) => (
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
	name: string;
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
								<CellCrest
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
