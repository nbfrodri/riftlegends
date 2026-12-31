import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { TeamPhoto } from "../../assets/team-photo";
import { usePersonPhotos } from "../../database/card/person-photo";
import { BestLine, type Period } from "./best-line";
import { CardLink, type Cards, useCards } from "./card-link";
import { ClubCrest } from "./club-crest";
import { DrawnPlayer } from "./drawn-player";
import {
	bestChampion,
	type ChampionTeam,
	championsPhoto,
	type PastClub,
	type PastPlayer,
} from "./history-view";
import { RoleMark } from "./role-mark";

/** The strip of the names, with a second line for who was the best. */
const STRIP = { names: 36, best: 46 };

/** The champions together; with the crest over them when some are not known. */
export function ChampionsPhoto({
	club,
	champions,
	period,
	className,
}: {
	club: PastClub;
	champions: ChampionTeam;
	/** What they were the best of. */
	period: Period;
	/** The slot: its size and its place. */
	className?: string;
}) {
	const { t } = useTranslation();
	const photoOf = usePersonPhotos();
	const cards = useCards();
	const names = useId();
	const nameOf = (player: PastPlayer) => names + player.id;
	const people = championsPhoto(champions).map(({ player, near }) => ({
		id: player.id,
		near,
		onOpen: opening(cards("player", player.id), nameOf(player)),
		...photoOf(player.id),
		drawing: <DrawnPlayer person={player} club={club} />,
		caption: (
			<Caption
				id={nameOf(player)}
				player={player}
				champions={champions}
				period={period}
			/>
		),
	}));
	const known = people.length;
	return (
		<div
			className={cn(
				"relative min-h-0 bg-[radial-gradient(70%_90%_at_50%_62%,color-mix(in_srgb,var(--color-line)_85%,transparent),transparent)] bg-surface",
				className,
			)}
		>
			{known > 0 && (
				<TeamPhoto
					people={people}
					label={t("history.champions")}
					strip={bestChampion(champions) ? STRIP.best : STRIP.names}
					className="size-full"
				/>
			)}
			{known < 5 && (
				<span
					aria-hidden="true"
					className={cn(
						"absolute",
						// The corner is over the heads; alone, it has it all.
						known > 0
							? "top-4 left-5"
							: "inset-x-8 inset-y-10 grid place-items-center",
					)}
				>
					<ClubCrest
						club={club}
						className={known > 0 ? "h-14 w-[72px]" : "max-h-[220px] size-full"}
					/>
				</span>
			)}
		</div>
	);
}

/** The photo gives the focus to the name, which does the same. */
const opening = (open: ReturnType<Cards>, name: string) =>
	open && (() => open(document.getElementById(name)));

function Caption({
	id,
	player,
	...best
}: {
	id: string;
	player: PastPlayer;
	champions: ChampionTeam;
	period: Period;
}) {
	return (
		<CardLink
			kind="player"
			of={player.id}
			id={id}
			className="grid h-full place-content-center justify-items-center px-2"
		>
			<span className="flex items-center gap-1.5">
				<RoleMark role={player.role} />
				<b
					className={cn(
						"leading-tight",
						player.name.length > 9 ? "text-[13px]" : "text-[15px]",
					)}
				>
					{player.name}
				</b>
			</span>
			<BestLine player={player.id} {...best} />
		</CardLink>
	);
}
