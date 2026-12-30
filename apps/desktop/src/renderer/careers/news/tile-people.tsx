import type { NewsItem } from "@rift-legends/contracts";
import { ratingText } from "@rift-legends/i18n";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EndMark } from "../mail/end-mark";
import type { Ending } from "../mail/letter";
import { usePlayersOf } from "./cover-art";
import { ClubFive, Portrait } from "./cover-parts";
import type { FigureOf, Side } from "./cover-people";
import { Crest, DIM, display } from "./drawing-parts";
import { toneOf } from "./kinds";
import { CrestGrid, PADDED } from "./tile-clubs";

// The small pictures of the news with people (plan 22; #2255).

type Told = { readonly item: NewsItem };

/** The winner and, smaller and grey, the other one. */
export const Pair = ({
	sides: [winner, loser],
}: {
	sides: readonly [Side, Side];
}) => (
	<span className="absolute inset-0 mx-auto flex max-w-[320cqh] items-end justify-center gap-[2%]">
		<Portrait
			id={winner.player}
			club={winner.club}
			className="h-full w-[52%]"
		/>
		<Portrait
			id={loser.player}
			club={loser.club}
			className="h-[78%] w-[44%] brightness-[.7] grayscale"
		/>
	</span>
);

/** Someone between the club they leave and the one they join. */
const Between = ({
	left,
	right,
	children,
}: {
	left?: ReactNode;
	right?: ReactNode;
	children: ReactNode;
}) => (
	<span className="absolute inset-x-[5%] inset-y-0 flex items-end justify-between">
		<span className="flex w-[18%] self-center">{left}</span>
		{children}
		<span className="flex w-[18%] justify-end self-center">{right}</span>
	</span>
);
const IN_SLOT = "h-[42cqh] w-[17cqw]";
const MIDDLE = "h-full w-1/2";

export function Move({ item, from, to }: Told & FigureOf<"move">) {
	const [who] = item.people;
	return (
		<Between
			left={
				from !== null && (
					<Crest club={from} className={cn(IN_SLOT, to !== null && DIM)} />
				)
			}
			right={to !== null && <Crest club={to} className={IN_SLOT} />}
		>
			{who && (
				<Portrait
					id={who.id}
					club={to ?? from}
					kind={who.kind === "player" ? "player" : "staff"}
					className={cn(MIDDLE, to === null && "grayscale")}
				/>
			)}
		</Between>
	);
}

/** The five of a week with their rating, or of a year. */
export function Best({
	players,
	best,
	isTall,
}: { best: string | undefined; isTall: boolean } & Pick<
	FigureOf<"lineup">,
	"players"
>) {
	const { i18n } = useTranslation();
	return (
		<span
			className={cn(
				"absolute inset-x-[calc(6*var(--u))] inset-y-0 mx-auto flex max-w-[560cqh] items-end gap-0.5",
				// Three over two: in a line they would be small in so tall a place.
				isTall &&
					"flex-wrap justify-center *:h-[49.5%]! *:w-[calc(33.3%-2px)] *:flex-none!",
			)}
		>
			{players.map(({ player, club, rating }) => {
				const isBest = player === best;
				return (
					<span
						key={player}
						className={cn(
							"flex min-w-0 flex-col",
							isBest ? "h-full flex-[1.25]" : "h-[88%] flex-1",
						)}
					>
						<Portrait id={player} club={club} className="min-h-0 flex-1" />
						{rating !== undefined && (
							<b
								className={cn(
									"py-[calc(6*var(--u))] text-center [font-size:calc(17*var(--u))]",
									display,
									isBest && "text-warn",
								)}
							>
								{ratingText(rating, i18n.language)}
							</b>
						)}
					</span>
				);
			})}
		</span>
	);
}

const ENDS: Readonly<Record<FigureOf<"outcome">["outcome"], Ending>> = {
	...{ kept: "good", won: "good", broken: "bad", lost: "bad" },
	void: "other",
};
/** Of the four steps of the popularity, how many each one has. */
const STEPS = [4, 3, 2, 1];

/** What someone has at their right: how known, how trusted or how it ended. */
function Beside({ item }: Told) {
	const { figure } = item;
	if (figure?.kind === "outcome")
		return (
			<span className="self-center">
				<EndMark end={ENDS[figure.outcome]} size={40} />
			</span>
		);
	if (figure?.kind === "trust")
		return (
			<span className="flex h-[78cqh] w-[calc(26*var(--u))] items-end self-center bg-line">
				<i
					className="w-full bg-bad"
					style={{ height: `${figure.share / 100}%` }}
				/>
			</span>
		);
	if (item.class !== "popularity") return null;
	const level = item.template === "legend" ? 4 : 3;
	return (
		<span className="grid h-[78cqh] gap-[calc(5*var(--u))] self-center">
			{STEPS.map((step) => (
				<i
					key={step}
					className={cn(
						"w-[calc(26*var(--u))]",
						step <= level ? "bg-warn" : "bg-line",
					)}
				/>
			))}
		</span>
	);
}

export function Someone({ item }: Told) {
	const { club = item.clubs[0], manager, hired } = item.values;
	const who = item.people.at(-1);
	const isManager = item.class === "manager" || item.class === "danger";
	const known = toneOf(item) === "bad" ? manager : (hired ?? manager);
	const crest = club !== undefined && <Crest club={club} className={IN_SLOT} />;
	if (!isManager && (!who || who.kind === "manager"))
		return <Five item={item} club={club} />;
	const isIn = isManager && toneOf(item) === "good";
	return (
		<Between
			left={!isIn && crest}
			right={isIn ? crest : <Beside item={item} />}
		>
			<Portrait
				id={(isManager ? known?.id : who?.id) ?? club ?? ""}
				name={isManager ? known?.nick : undefined}
				club={club}
				kind={isManager || who?.kind !== "player" ? "staff" : "player"}
				className={MIDDLE}
			/>
		</Between>
	);
}

function Five({ item, club }: Told & { club: string | undefined }) {
	const playersOf = usePlayersOf(item);
	if (club === undefined) return null;
	const players = playersOf(club);
	return players.length > 0 ? (
		<ClubFive
			club={club}
			players={players}
			best={item.class === "title" ? item.values.player : undefined}
			className="absolute! inset-x-[4%] bottom-0 h-[92%]"
		/>
	) : (
		<CrestGrid clubs={[club]} columns={1} className={PADDED} />
	);
}

/** Two clubs that have not met yet: someone of each. */
export const EvenPair = ({ sides }: { sides: readonly Side[] }) => (
	<span className="absolute inset-0 mx-auto flex max-w-[320cqh] items-end justify-center gap-[2%]">
		{sides.map((side) => (
			<Portrait
				key={side.club}
				id={side.player}
				club={side.club}
				className="h-full w-[48%]"
			/>
		))}
	</span>
);
