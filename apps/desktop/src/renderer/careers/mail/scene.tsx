import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { PersonFace, PersonPhoto } from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { Crest, display, Person } from "../news/drawing-parts";
import { useCast } from "../news/news-data";
import { EndMark } from "./end-mark";
import { type Letter, type Someone, someone } from "./letter";

// Who a message is from and about, large in the one that is open and small in
// the lists (#2123, design A).

/** Next to each other there is room for no more. */
const IN_SCENE = 5;

const Clubs = ({ clubs }: Pick<Letter, "clubs">) => (
	<ul className="absolute inset-y-[6%] left-[5%] grid content-center gap-[2.5cqh]">
		{clubs.map(({ club, amount, outcome }) => (
			<li key={club} className="flex items-center gap-4">
				<Crest
					club={club}
					className={
						clubs.length > 3 ? "h-[9cqh] w-[11cqw]" : "h-[17cqh] w-[14cqw]"
					}
				/>
				<b className={cn("text-[5.4cqw]", display)}>{amount}</b>
				{outcome && (
					<Tooltip content={outcome.text}>
						<span>
							<EndMark end={outcome.end} size={24} />
							<span className="sr-only">{outcome.text}</span>
						</span>
					</Tooltip>
				)}
			</li>
		))}
	</ul>
);

const Few = ({ people }: Pick<Letter, "people">) => (
	<span className="absolute inset-0 grid auto-cols-fr grid-flow-col">
		{people.slice(0, IN_SCENE).map(({ person, kind }) => (
			<span key={person.id} className="relative min-w-0">
				<Person person={person} kind={kind} className="inset-x-0 h-[94%]" />
			</span>
		))}
	</span>
);

/** The people of a message, large: who writes and who it is about. */
export function Scene({
	letter: { people, clubs, team },
	isOfNow,
}: {
	letter: Letter;
	/** The five of the club are still those of the message. */
	isOfNow: boolean;
}) {
	const cast = useCast();
	const [one, ...others] = people;
	const [club] = clubs;
	if (others.length) return <Few people={people} />;
	if (one && club)
		return (
			<>
				{clubs.length > 1 ? (
					<Clubs clubs={clubs} />
				) : (
					<span className="absolute top-[10%] left-[6%]">
						<Crest club={club.club} className="h-[50cqh] w-[34cqw]" />
					</span>
				)}
				<Person {...one} className="right-0 h-[96%] w-[58%]" />
			</>
		);
	if (one) return <Person {...one} className="inset-x-0 h-[96%]" />;
	const five = isOfNow && team !== null && !club ? cast.lineupOf(team) : [];
	if (five.length)
		return (
			<Few people={five.map(({ player }) => someone(cast, team)(player))} />
		);
	const crest = club?.club ?? team;
	return (
		crest !== null && (
			<span className="absolute inset-0 grid place-items-center pb-[8%]">
				<Crest club={crest} className="h-[58cqh] w-[52cqw]" />
			</span>
		)
	);
}

const Face = ({ person, kind }: Someone) => (
	<span className="relative grid min-w-0 place-items-center overflow-hidden bg-surface">
		{kind === "staff" ? (
			<PersonPhoto
				person={person}
				kind={kind}
				className="absolute inset-0 size-full"
			/>
		) : (
			<PersonFace person={person} kind={kind} />
		)}
	</span>
);

/** The first picture of a message, small; its text says who they are. */
export function Thumb({
	letter: { people, clubs, team },
	className,
}: {
	letter: Letter;
	className: string;
}) {
	const { teamName } = useCast();
	const club = clubs[0]?.club;
	const crest = (id: string, size: string) => (
		<TeamCrest id={id} name={teamName(id)} className={size} />
	);
	const own = club ?? team;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative grid shrink-0 auto-cols-fr grid-flow-col gap-[2px] bg-surface",
				className,
			)}
		>
			{people.slice(0, 2).map((one) => (
				<Face key={one.person.id} {...one} />
			))}
			{people.length === 0 && own !== null && (
				<span className="grid place-items-center">
					{crest(own, "h-[62%] w-[70%]")}
				</span>
			)}
			{people.length > 0 && club !== undefined && (
				<span className="absolute right-0 bottom-0 bg-canvas p-[3px]">
					{crest(club, "h-[18px] w-[22px]")}
				</span>
			)}
		</span>
	);
}
