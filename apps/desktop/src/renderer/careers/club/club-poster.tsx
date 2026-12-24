import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { competitionName } from "../../competition/names";
import { Level } from "../../database/staff-person";
import { CountryFlag } from "../../draft/country-flag";
import { TeamCrest } from "../../draft/team-crest";
import type { Club, League } from "./club-asks";
import { PurseBlock, usePurses } from "./club-money";
import {
	Face,
	HeadCoach,
	headCoachOf,
	OtherStaff,
	Substitutes,
} from "./club-people";

/** A club's name breaks rather than leaving its panel. */
export const clubName =
	"font-bold font-display leading-[1.12] tracking-[-0.03em] [overflow-wrap:anywhere]";

/** The longest name of the content has 29 letters. */
function nameSize({ length }: string) {
	if (length > 20) return "text-[19px]";
	if (length > 12) return "text-[23px]";
	return length > 8 ? "text-[25px]" : "text-[34px]";
}

/** The chosen club as a poster: its five, its staff and its money (#2007). */
export function ClubPoster({
	club,
	league,
	next,
}: {
	club: Club;
	league: League;
	/** The step's way on, in the poster's last corner. */
	next: ReactNode;
}) {
	const { t } = useTranslation();
	const title = useId();
	const purses = usePurses([league])(club);
	const coach = headCoachOf(club);
	return (
		<section
			aria-labelledby={title}
			className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-[2px]"
		>
			<div className="grid min-h-0 grid-cols-[clamp(212px,17.5vw,340px)_minmax(0,1fr)]">
				<div className="flex min-h-0 min-w-0 flex-col justify-between gap-2 bg-panel p-[clamp(14px,2.2vh,28px)]">
					<div className="grid justify-items-start gap-2.5">
						<TeamCrest
							id={club.id}
							name={club.name}
							className="h-[clamp(76px,13vh,160px)] w-[clamp(104px,9vw,190px)] object-left"
						/>
						<h2 id={title} className={cn(clubName, nameSize(club.name))}>
							{club.name}
						</h2>
						<ul className="grid gap-1 text-[15px] text-muted">
							<li>
								<Place n={club.leagueRank} />{" "}
								{t("newCareer.ofLeague", {
									league: competitionName(t, league.id),
								})}
							</li>
							<li>
								<Place n={club.worldPlace} /> {t("career.home.placeIn.world")}
							</li>
						</ul>
					</div>
					<Substitutes club={club} />
				</div>
				<ul
					aria-label={t("newCareer.startersOf", { team: club.name })}
					className="grid min-h-0 grid-cols-5 gap-[2px] bg-canvas pl-[2px]"
				>
					{club.starters.map((player) => (
						<Starter key={player.id} player={player} club={club} />
					))}
				</ul>
			</div>
			<div className="flex h-[88px] items-center gap-6 bg-panel pr-4">
				{coach && (
					<div className="flex h-full min-w-0 items-center gap-3">
						<span
							aria-hidden="true"
							className="block h-full w-[76px] shrink-0 overflow-hidden bg-surface"
						>
							<Face
								person={coach}
								club={club}
								kind="staff"
								className="size-full"
							/>
						</span>
						<div className="grid min-w-0 gap-1.5">
							<HeadCoach person={coach} className="text-[15px]" />
							<span className="text-[13px] text-muted leading-none">
								{t("staff.role.headCoach")}
							</span>
						</div>
					</div>
				)}
				<div className={cn("shrink-0", !coach && "pl-4")}>
					<OtherStaff club={club} names />
				</div>
				<div className="ml-auto grid w-[clamp(400px,40vw,760px)] shrink-0 grid-cols-2 gap-6">
					{purses.map((purse) => (
						<PurseBlock key={purse.key} purse={purse} />
					))}
				</div>
				{next}
			</div>
		</section>
	);
}

/** «1.º», the figure of a line that says where. */
export function Place({ n }: { n: number }) {
	const { t } = useTranslation();
	return <b className="text-text">{t("career.home.place", { n })}</b>;
}

function Starter({
	player,
	club,
}: {
	player: Club["starters"][number];
	club: Club;
}) {
	return (
		<li className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_clamp(34px,4.6vh,48px)]">
			<div className="relative min-h-0 overflow-hidden bg-surface">
				<Face
					person={{ id: player.id, name: player.handle }}
					club={club}
					className="absolute top-2 -left-[15%] h-[108%] w-[130%] max-w-none"
				/>
				<span className="absolute bottom-0 left-0 bg-panel px-2.5 pt-2 pb-1">
					<Level
						value={player.level}
						className="font-display text-[clamp(32px,4.8vh,54px)] tracking-[-0.03em]"
					/>
				</span>
			</div>
			<span className="flex min-w-0 items-center gap-1.5 bg-panel px-2.5 pb-1 font-semibold text-[clamp(15px,1.9vh,20px)] leading-tight">
				<GameRoleIcon role={player.role} size={16} />
				<span className="truncate">{player.handle}</span>
				<CountryFlag
					country={player.nationality}
					className="h-3 w-[18px] shrink-0"
				/>
			</span>
		</li>
	);
}
