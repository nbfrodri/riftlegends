import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Award } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { TeamCrest } from "../../draft/team-crest";
import { Face } from "../club/club-people";
import { EventLogo } from "./event-logo";
import type { Honour, PastClub, PastPerson, PastPlayer } from "./history-view";
import { useFinish } from "./use-finish";

export interface LostFinal extends Honour {
	readonly winner: PastClub;
}

/** With more honours than this, their logos say it all. */
const WITH_WORDS = 3;

/** A club in one year: what it won and lost, and who played. */
export function YearPoster({
	club,
	year,
	titles,
	lostFinals,
	place,
	league,
	coach,
	players,
	mvp,
}: {
	club: PastClub;
	year: number;
	titles: readonly Honour[];
	lostFinals: readonly LostFinal[];
	/** In its league; `null` for a real year. */
	place: number | null;
	league: string;
	coach: PastPerson | null;
	/** By role; of the real years, only who is still in the game. */
	players: readonly PastPlayer[];
	/** The id of the best one, if any. */
	mvp: string | null;
}) {
	const { t } = useTranslation();
	const words = titles.length + lostFinals.length <= WITH_WORDS;
	const none = titles.length + lostFinals.length === 0;
	return (
		<article className="flex min-h-0 flex-col bg-panel">
			<div className="flex h-[50px] shrink-0 items-center gap-4 px-4">
				<h2 className="font-bold font-display text-[25px] leading-none tracking-[-0.03em]">
					{year}
				</h2>
				<div className="flex min-w-0 flex-1 items-center gap-4 text-[14px]">
					{titles.map(({ tournament, name }) => (
						<Result key={name} text={t("history.title", { competition: name })}>
							<EventLogo competition={tournament} className="size-7" />
							{words && <b>{t("history.champion")}</b>}
						</Result>
					))}
					{lostFinals.map(({ tournament, name, winner }) => (
						<Result
							key={name}
							text={t("history.lostFinalWith", {
								team: winner.name,
								competition: name,
							})}
						>
							<EventLogo
								competition={tournament}
								className="size-6 opacity-60 grayscale"
							/>
							{words && (
								<span className="text-muted">{t("history.finalWith")}</span>
							)}
							<TeamCrest
								id={winner.id}
								name={winner.name}
								className="h-5 w-6"
							/>
						</Result>
					))}
					{none && <NoHonours place={place} league={league} />}
				</div>
				{coach && (
					<span className="-mr-4 flex h-full items-center gap-2">
						<b className="text-[14px]">{coach.name}</b>
						<span
							aria-hidden="true"
							className="h-full w-[50px] overflow-hidden bg-surface"
						>
							<Face
								person={coach}
								club={club}
								kind="staff"
								className="size-full"
							/>
						</span>
					</span>
				)}
			</div>
			<Lineup club={club} year={year} players={players} mvp={mvp} />
		</article>
	);
}

function NoHonours({
	place,
	league,
}: {
	place: number | null;
	league: string;
}) {
	const { t } = useTranslation();
	const finish = useFinish();
	return (
		<span className="text-muted">
			{place === null
				? t("history.nothingWon")
				: t("history.placeIn", { place: finish(place), league })}
		</span>
	);
}

const Result = ({ text, children }: { text: string; children: ReactNode }) => (
	<Tooltip content={text}>
		<span
			role="img"
			aria-label={text}
			className="flex shrink-0 items-center gap-1.5"
		>
			{children}
		</span>
	</Tooltip>
);

/** The five side by side; the crest takes the place of who is not known. */
function Lineup({
	club,
	year,
	players,
	mvp,
}: {
	club: PastClub;
	year: number;
	players: readonly PastPlayer[];
	mvp: string | null;
}) {
	const { t } = useTranslation();
	const missing = 5 - players.length;
	return (
		<div className="flex min-h-0 flex-1 bg-surface">
			{missing > 0 && (
				<span
					aria-hidden="true"
					className="grid min-h-0 min-w-0 place-items-center"
					style={{ flex: missing }}
				>
					<TeamCrest
						id={club.id}
						name={club.name}
						className="h-[62%] max-h-[180px] w-[70%] max-w-[220px]"
					/>
				</span>
			)}
			{players.length > 0 && (
				<ul
					aria-label={t("history.teamOf", { year })}
					className="flex min-h-0 min-w-0"
					style={{ flex: players.length }}
				>
					{players.map((player) => {
						const best = player.id === mvp;
						return (
							<li
								key={player.id}
								className={cn(
									"flex min-h-0 min-w-0 flex-col",
									best ? "flex-[1.22]" : "flex-1",
								)}
							>
								<span
									aria-hidden="true"
									className="block min-h-0 flex-1 overflow-hidden"
								>
									<Face person={player} club={club} className="size-full" />
								</span>
								<span className="flex h-8 shrink-0 items-center justify-center gap-1.5 bg-canvas px-1">
									{best ? (
										<Award
											role="img"
											aria-label={t("history.mvp.mark")}
											size={16}
											className="shrink-0 text-warn"
										/>
									) : (
										<span aria-hidden="true" className="inline-flex text-muted">
											<GameRoleIcon role={player.role} size={16} />
										</span>
									)}
									<b className="truncate text-[14px] leading-tight">
										{player.name}
									</b>
								</span>
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
