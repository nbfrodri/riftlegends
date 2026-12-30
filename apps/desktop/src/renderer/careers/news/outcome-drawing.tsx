import type { NewsFigure } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { toneOf, withSign } from "../../fans/club-fans";
import { useMoney } from "../../money";
import { useEffectText } from "../decision/stakes";
import { EndMark } from "../mail/end-mark";
import type { Ending } from "../mail/letter";
import { Crest, type Drawn, display, Person } from "./drawing-parts";
import { useCast } from "./news-data";

// How a decision of the user's ended (plan 55, §4; #2090): its mark and what
// it gave or took, over whom it was about.

type Ended = Extract<NewsFigure, { kind: "outcome" }>;

const ENDS: Readonly<Record<Ended["outcome"], Ending>> = {
	...{ kept: "good", won: "good", broken: "bad", lost: "bad" },
	void: "other",
};

/** The first of what it moved is the large one; its text has the rest. */
export function Outcome({ figure, item, isLarge }: Drawn<"outcome">) {
	const { money, short } = useMoney();
	const cast = useCast();
	const what = useEffectText();
	const { club = "" } = item.values;
	const [who] = item.people;
	const mark = <EndMark end={ENDS[figure.outcome]} size={isLarge ? 64 : 40} />;
	const people = who
		? [cast.person(who.id, club)]
		: cast.lineupOf(club).map(({ player }) => cast.person(player, club));
	if (!isLarge)
		return (
			<span className="absolute inset-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
				{mark}
				{figure.amounts[0] ? (
					<b
						className={cn(
							"text-[max(15px,11cqw)]",
							display,
							toneOf(figure.amounts[0].amount),
						)}
					>
						{withSign(
							figure.amounts[0].amount,
							short(Math.abs(figure.amounts[0].amount)),
						)}
					</b>
				) : (
					<Crest club={club} className="h-[34cqh] w-[30cqw]" />
				)}
			</span>
		);
	return (
		<>
			<span className="absolute inset-x-0 bottom-0 grid h-[72%] auto-cols-fr grid-flow-col">
				{people.map((person) => (
					<span key={person.id} className="relative min-w-0">
						<Person
							person={person}
							kind={cast.isStaff(person.id) ? "staff" : "player"}
							isWhole={false}
							className="inset-x-0 h-full"
						/>
					</span>
				))}
			</span>
			<span className="absolute top-[5%] left-[4%] flex items-center gap-4">
				{mark}
				<span className="grid gap-2">
					{figure.amounts.map(({ kind, season, amount }) => (
						<span key={`${kind}-${season}`}>
							<b
								className={cn(
									"block text-[clamp(26px,5cqw,44px)]",
									display,
									toneOf(amount),
								)}
							>
								{withSign(amount, money(Math.abs(amount)))}
							</b>
							<span className="mt-1 block text-[15px] leading-tight">
								{what({ kind, season })}
							</span>
						</span>
					))}
				</span>
			</span>
		</>
	);
}
