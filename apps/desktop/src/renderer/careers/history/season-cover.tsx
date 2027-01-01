import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { competitionName, isInternational } from "../../competition/names";
import { Face } from "../club/club-people";
import { BestLine } from "./best-line";
import { CardLink, ClubLink } from "./card-link";
import { ChampionsPhoto } from "./champions-photo";
import { ClubCrest } from "./club-crest";
import { EventLogo } from "./event-logo";
import type {
	ChampionTeam,
	Edition,
	PastClub,
	PastPerson,
} from "./history-view";
import { SplitCards } from "./split-cards";
import { useFinish } from "./use-finish";
import { Versus } from "./versus";

/** The champion of a competition, as the front page of the year. */
export function SeasonCover({
	competition,
	editions,
	open,
	onOpenEdition,
	untitled,
	real,
	champions,
	places,
	own,
	onOpenFinal,
}: {
	competition: string;
	/** One for each title: the splits of a league, in order. */
	editions: readonly Edition[];
	/** Which one is on the cover. */
	open: number;
	onOpenEdition: (edition: number) => void;
	/** The split of the league that has no champion, if any. */
	untitled?: string | undefined;
	/** Before the career: only the titles and the finals are known. */
	real: boolean;
	/** `null` when nobody who won it is known. */
	champions: ChampionTeam | null;
	places: readonly { club: PastClub; place: number }[];
	/** The club of the user. */
	own: string | null;
	onOpenFinal?: (() => void) | undefined;
}) {
	const { t } = useTranslation();
	const edition = editions[open];
	if (!edition) return null;
	const { champion, split } = edition;
	const period = split ? "split" : "tournament";
	return (
		<article className="flex min-h-0 flex-col bg-panel">
			<div className="relative min-h-0 flex-1">
				<ChampionsPhoto
					club={champion}
					champions={champions ?? NOBODY}
					period={period}
					className="size-full"
				/>
				{champions?.coach && (
					<Chip
						person={champions.coach}
						club={champion}
						kind="staff"
						note={t("staff.role.headCoach")}
						className="top-3 left-3"
					/>
				)}
				<div className="absolute top-3 right-3 grid gap-1.5">
					{champions?.others.map((person) => (
						<Chip
							key={person.id}
							person={person}
							club={champion}
							kind="player"
							note={t("history.games", { count: person.games })}
							className="static"
						>
							<BestLine
								player={person.id}
								champions={champions}
								period={period}
							/>
						</Chip>
					))}
					{champions?.substitutes.map((person) => (
						<Chip
							key={person.id}
							person={person}
							club={champion}
							kind="player"
							note={t("history.substitute")}
							className="static"
						/>
					))}
				</div>
			</div>
			<div className="grid shrink-0 grid-cols-[minmax(0,1fr)] gap-4 px-5 pt-4 pb-3.5">
				<div className="flex items-center gap-4">
					<span aria-hidden="true">
						<EventLogo competition={competition} className="size-[62px]" />
					</span>
					<Headline competition={competition} edition={edition} />
					<span className="flex shrink-0 items-center gap-3">
						<span aria-hidden="true">
							<ClubCrest club={champion} className="h-12 w-14" />
						</span>
						<Versus
							edition={edition}
							crest="h-10 w-12"
							opens
							className="font-bold font-display text-[36px] tracking-[-0.03em]"
						/>
					</span>
				</div>
				{editions.length > 1 && (
					<SplitCards
						league={competitionName(t, competition)}
						editions={editions}
						open={open}
						onOpen={onOpenEdition}
						untitled={untitled}
					/>
				)}
				{real && (
					<Tooltip focusable content={t("history.before")}>
						<span className="w-fit text-[13px] text-muted">
							{t("history.source")}
						</span>
					</Tooltip>
				)}
				{places.length > 0 && (
					<div className="flex items-end gap-5 border-canvas border-t pt-3">
						<Places places={places} own={own} />
						{onOpenFinal && (
							<Button
								variant="secondary"
								className="shrink-0 px-3 py-[6px] text-[14px]"
								onClick={onOpenFinal}
							>
								{t("history.openFinal")}
							</Button>
						)}
					</div>
				)}
			</div>
		</article>
	);
}

const NOBODY: ChampionTeam = {
	players: [],
	others: [],
	substitutes: [],
	coach: null,
	mvp: null,
	finalMvp: null,
};

/** «gana el Summer Split de la LEC». */
function useWinsText() {
	const { t } = useTranslation();
	return (competition: string, split: Edition["split"]) => {
		const league = competitionName(t, competition);
		if (split?.own) return t("history.wins.league", { league: split.name });
		if (split) return t("history.wins.split", { split: split.name, league });
		return isInternational(competition)
			? t(`history.wins.${competition}`)
			: t("history.wins.league", { league });
	};
}

function Headline({
	competition,
	edition,
}: {
	competition: string;
	edition: Edition;
}) {
	const winsText = useWinsText();
	const { champion, split } = edition;
	const long = champion.name.length > 20;
	const nameSize = champion.name.length > 12 ? "text-[25px]" : "text-[34px]";
	return (
		<h2 className="min-w-0 flex-1 font-bold font-display tracking-[-0.03em]">
			<CardLink
				kind="club"
				of={champion.id}
				className={cn(
					"-mx-1 block text-balance rounded-control px-1 text-left",
					long ? "text-[21px]" : nameSize,
					// After the size, which would reset it.
					"leading-[1.05]",
				)}
			>
				{champion.name}
			</CardLink>
			<span
				className={cn(
					"block text-balance",
					long || split ? "text-[18px]" : "text-[22px]",
					"leading-[1.05]",
				)}
			>
				{winsText(competition, split)}
			</span>
		</h2>
	);
}

function Places({
	places,
	own,
}: {
	places: readonly { club: PastClub; place: number }[];
	own: string | null;
}) {
	const { t } = useTranslation();
	const finish = useFinish();
	return (
		<ol
			aria-label={t("history.places")}
			className="flex min-w-0 flex-1 justify-between"
		>
			{places.map(({ club, place }) => (
				<li
					key={club.id}
					className={cn(
						"grid justify-items-center gap-1",
						club.id === own && "text-action",
					)}
				>
					<ClubLink club={club} className="h-7 w-[34px]" />
					<b className="text-[13px] leading-none">{finish(place)}</b>
				</li>
			))}
		</ol>
	);
}

/** Someone of the team who is not in the photo. */
function Chip({
	person,
	club,
	kind,
	note,
	className,
	children,
}: {
	person: PastPerson;
	club: PastClub;
	kind: "player" | "staff";
	note: string;
	/** Its corner of the photo. */
	className: string;
	children?: ReactNode;
}) {
	return (
		<CardLink
			kind={kind}
			of={person.id}
			className={cn(
				"absolute flex items-center gap-2.5 bg-canvas pr-3 text-left",
				className,
			)}
		>
			<span
				aria-hidden="true"
				className="block min-h-[46px] w-[46px] self-stretch overflow-hidden bg-surface"
			>
				<Face person={person} club={club} kind={kind} className="size-full" />
			</span>
			<span className="grid py-1">
				<b className="text-[14px] leading-tight">{person.name}</b>
				<span className="text-[13px] text-muted leading-tight">{note}</span>
				{children}
			</span>
		</CardLink>
	);
}
