import type { Role } from "@rift-legends/contracts";
import { ratingText } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Crown, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { CompetitionLogo } from "../../competition/competition-logo";
import { percent } from "../board-trust";
import {
	Crest,
	type Drawn,
	display,
	NoClub,
	Person,
	Plate,
	Share,
} from "./drawing-parts";
import { useCast } from "./news-data";

// The drawings of the news with people (#2044): each one whole in a slot of
// its own, over the foot of the drawing.

/** Someone to one side; their club to the other, if there is room for it. */
const half = "left-0 h-[94%] w-[54%]";
const beside =
	"absolute inset-y-0 right-[5%] left-[56%] flex flex-col items-center justify-center gap-[7cqh]";
const besideCrest = "h-[30cqh] w-[34cqw]";

/** Both best players, the one who lost behind; or their clubs. */
export function Series({
	figure: { sides, chance },
	item,
	isLarge,
}: Drawn<"series">) {
	const { t } = useTranslation();
	const cast = useCast();
	const [winner, loser] = sides;
	const score = `${winner.games}–${loser.games}`;
	const { competition } = item.values;
	const isTitle = item.class === "title" && competition !== undefined;
	const odds = t("career.news.odds", {
		percent: item.values.percent ?? percent(chance),
	});
	const side = ({ club, player }: typeof winner, className: string) =>
		player === null ? (
			<span
				className={cn(
					"absolute bottom-0 flex items-center justify-center",
					className,
				)}
			>
				<Crest club={club} className="h-[52cqh] w-[42cqw]" />
			</span>
		) : (
			<Person
				person={cast.person(player, club)}
				kind="player"
				className={className}
			/>
		);
	if (!isLarge)
		return (
			<>
				{side(winner, half)}
				<span className={beside}>
					{isTitle && (
						<CompetitionLogo
							id={competition}
							className="size-[min(42cqh,34cqw)]"
						/>
					)}
					<b className={cn("text-[max(15px,13cqw)]", display)}>{score}</b>
					{!isTitle && (
						<Share value={chance} fill="bg-action" className="h-2 w-full" />
					)}
				</span>
			</>
		);
	return (
		<>
			{side(loser, "right-0 h-[80%] w-[54%] opacity-55 grayscale")}
			{side(winner, half)}
			{isTitle && (
				<span className="absolute top-[4%] right-[4%]">
					<CompetitionLogo id={competition} className="size-[15cqh]" />
				</span>
			)}
			<Plate className="gap-[3.4cqw] px-[3.4cqw] py-[2.4cqh]">
				<Crest club={winner.club} className="h-[8cqw] w-[9.5cqw]" />
				<b className={cn("text-[7cqw]", display)}>{score}</b>
				<Crest club={loser.club} className="h-[8cqw] w-[9.5cqw] opacity-60" />
			</Plate>
			{!isTitle && (
				<Tooltip content={odds}>
					<span
						role="img"
						aria-label={odds}
						className="absolute inset-x-0 bottom-0"
					>
						<Share value={chance} fill="bg-action" className="h-3" />
					</span>
				</Tooltip>
			)}
		</>
	);
}

/** From the club at the left to the one at the right. */
export function Move({
	figure: { from, to, until },
	item,
	isLarge,
}: Drawn<"move">) {
	const { t } = useTranslation();
	const cast = useCast();
	const [who] = item.people;
	const size = "h-[22cqw] max-h-[56cqh] w-[21cqw]";
	return (
		<>
			{who && (
				<Person
					person={cast.person(who.id, to ?? from)}
					kind={who.kind === "player" ? "player" : "staff"}
					className="left-[27%] h-[95%] w-[46%]"
				/>
			)}
			<span className="absolute inset-y-0 left-[3%] flex items-center opacity-55 grayscale">
				{from === null ? (
					<NoClub className={size} />
				) : (
					<Crest club={from} className={size} />
				)}
			</span>
			<span className="absolute inset-y-0 right-[3%] flex items-center">
				{to === null ? (
					<NoClub className={size} />
				) : (
					<Crest club={to} className={size} />
				)}
			</span>
			{isLarge && until !== null && (
				<Plate className="px-4 py-2.5">
					<b className="text-[max(15px,2.8cqw)] leading-none">
						{t("contract.until", { year: until })}
					</b>
				</Plate>
			)}
		</>
	);
}

/** Up to five players of a lineup, each with their club (once if they share it) and position. */
export function Five({
	players,
	mvp,
}: {
	players: readonly {
		readonly player: string;
		readonly club: string;
		readonly role: Role;
	}[];
	mvp?: string | undefined;
}) {
	const { t } = useTranslation();
	const cast = useCast();
	const clubs = new Set(players.map(({ club }) => club));
	const [shared] = clubs.size === 1 ? clubs : [];
	return (
		<span className="absolute inset-0 grid auto-cols-fr grid-flow-col">
			{shared && (
				<span className="absolute inset-x-0 top-[5%] flex justify-center">
					<Crest club={shared} className="h-[17cqh] w-[24cqw]" />
				</span>
			)}
			{players.map(({ player: id, club, role }) => {
				const person = cast.person(id, club);
				return (
					<span key={id} className="relative min-w-0">
						{!shared && (
							<span className="absolute inset-x-0 top-[6%] flex justify-center">
								<Crest club={club} className="h-[18cqh] w-[15cqw]" />
							</span>
						)}
						<Person
							person={person}
							kind="player"
							isWhole={false}
							className="inset-x-0 h-[74%]"
						/>
						<span className="absolute inset-x-0 bottom-0 bg-canvas text-[max(13px,1.5cqw)] leading-none">
							<span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 px-1 py-2">
								<GameRoleIcon role={role} size={16} />
								<b className="min-w-0 break-words">{person.handle}</b>
							</span>
							{id === mvp && (
								<b
									className={cn(
										"block bg-action py-1.5 text-center text-on-action",
										display,
									)}
								>
									{t("career.news.mvp")}
								</b>
							)}
						</span>
					</span>
				);
			})}
		</span>
	);
}

/** The five of a week in two rows, each with their club and rating beside them. */
function FiveOfWeek({ figure: { players } }: Pick<Drawn<"lineup">, "figure">) {
	const { i18n } = useTranslation();
	const cast = useCast();
	return (
		<span className="absolute inset-0 grid grid-cols-6 grid-rows-2">
			{players.map(({ player: id, club, role, rating }, place) => {
				const person = cast.person(id, club);
				return (
					<span
						key={id}
						className={cn(
							"col-span-2 flex min-h-0 min-w-0 flex-col",
							// The two of the second row, in the middle.
							place === 3 && "col-start-2",
						)}
					>
						<span className="relative min-h-0 flex-1">
							<Person
								person={person}
								kind="player"
								className="left-[2%] h-[95%] w-[60%]"
							/>
							<span className="absolute inset-y-0 right-[4%] left-[63%] flex flex-col items-center justify-center gap-[3cqh]">
								<Crest club={club} className="h-[14cqh] w-[10cqw]" />
								{rating !== undefined && (
									<b className={cn("text-[max(16px,3.6cqw)]", display)}>
										{ratingText(rating, i18n.language)}
									</b>
								)}
							</span>
						</span>
						<span className="flex items-center justify-center gap-x-1.5 bg-canvas px-1 py-2 text-[max(13px,1.8cqw)] leading-none">
							<GameRoleIcon role={role} size={16} />
							<b className="min-w-0 break-words">{person.handle}</b>
						</span>
					</span>
				);
			})}
		</span>
	);
}

/**
 * The five of the season or the week; in small, or if they left the MVP out,
 * the best one and where.
 */
export function Lineup({ figure, item, isLarge }: Drawn<"lineup">) {
	const cast = useCast();
	const { player, competition } = item.values;
	const inFive = figure.players.find((one) => one.player === player);
	const club = item.values.club ?? inFive?.club;
	if (isLarge && item.class === "weekly") return <FiveOfWeek figure={figure} />;
	if (player === undefined || (isLarge && inFive))
		return <Five players={figure.players} mvp={player} />;
	return (
		<>
			<Person
				person={cast.person(player, club)}
				kind="player"
				className={half}
			/>
			{competition !== undefined && (
				<span className={beside}>
					<CompetitionLogo
						id={competition}
						className="size-[min(52cqh,34cqw)]"
					/>
				</span>
			)}
		</>
	);
}

/** How much trust the manager of a club has left. */
export function Trust({
	figure: { club, share },
	item,
	isLarge,
}: Drawn<"trust">) {
	const { t } = useTranslation();
	const cast = useCast();
	const { manager } = item.values;
	const name = cast.teamName(club);
	return (
		<>
			<Person
				person={{
					id: manager?.id ?? club,
					handle: manager?.nick ?? name,
					team: club,
					teamName: name,
				}}
				kind="staff"
				className="left-0 h-[92%] w-[50%]"
			/>
			<span className="absolute inset-y-0 right-[6%] left-[53%] flex flex-col items-start justify-center gap-[max(6px,4cqh)]">
				<Crest club={club} className="h-[28cqh] w-[20cqw]" />
				<b className={cn("text-[max(16px,9cqw)] text-bad", display)}>
					{t("career.trust.percent", { percent: percent(share) })}
				</b>
				<Share
					value={share}
					fill="bg-bad"
					className="h-[max(8px,3cqh)] w-full"
				/>
				{isLarge && (
					<span className="text-[max(14px,2.6cqw)] leading-tight">
						{t("career.news.trust")}
					</span>
				)}
			</span>
		</>
	);
}

const MARKS: Partial<Record<Drawn["item"]["template"], typeof Crown>> = {
	legend: Crown,
	star: Star,
};

/** Without a figure: who it is about and their club, or the club alone. */
export function Someone({ item }: Pick<Drawn, "item">) {
	const cast = useCast();
	// Who arrives is after who leaves.
	const who = item.people.at(-1);
	const { club = item.clubs[0], competition, manager, hired } = item.values;
	const nick = (hired ?? manager)?.nick;
	const Mark = MARKS[item.template];
	const emblems = (size: string) => (
		<>
			{item.class === "title" && competition !== undefined && (
				<CompetitionLogo id={competition} className="size-[30cqh]" />
			)}
			{club !== undefined && <Crest club={club} className={size} />}
		</>
	);
	if (!who)
		return (
			<span className="absolute inset-0 flex items-center justify-center gap-[8cqw]">
				{emblems("h-[56cqh] w-[44cqw]")}
			</span>
		);
	const person = cast.person(who.id, club);
	return (
		<>
			<Person
				person={
					who.kind === "manager" && nick !== undefined
						? { ...person, handle: nick }
						: person
				}
				kind={who.kind === "player" ? "player" : "staff"}
				className={half}
			/>
			<span className={beside}>
				{Mark && (
					<Mark
						aria-hidden="true"
						strokeWidth={2.2}
						className="size-[24cqh] text-warn"
					/>
				)}
				{emblems(besideCrest)}
			</span>
		</>
	);
}
