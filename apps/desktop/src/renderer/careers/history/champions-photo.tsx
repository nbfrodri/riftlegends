import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Award } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { TeamPhoto } from "../../assets/team-photo";
import { usePersonPhotos } from "../../database/card/person-photo";
import { TeamCrest } from "../../draft/team-crest";
import { DrawnPlayer } from "./drawn-player";
import {
	type ChampionTeam,
	championsPhoto,
	type PastClub,
	type PastPlayer,
} from "./history-view";

/** The strip of the names, with a second line for who was the best. */
const STRIP = { names: 36, best: 46 };
/** Of the width, in percent: what the known ones of a real year take. */
const widthOf = (known: number) => Math.min(known * 29, 84);

/** The champions together; beside the crest when some are not known. */
export function ChampionsPhoto({
	club,
	champions,
	period,
	className,
}: {
	club: PastClub;
	champions: ChampionTeam;
	/** What they were the best of. */
	period: "tournament" | "split";
	/** The slot: its size and its place. */
	className?: string;
}) {
	const { t } = useTranslation();
	const photoOf = usePersonPhotos();
	const { mvp, finalMvp } = champions;
	const people = championsPhoto(champions).map(({ player, near }) => ({
		id: player.id,
		near,
		...photoOf(player.id),
		drawing: <DrawnPlayer person={player} club={club} />,
		caption: (
			<Caption
				player={player}
				award={awardOf(player.id, { mvp, finalMvp }, period)}
			/>
		),
	}));
	const some = people.length < 5;
	return (
		<div
			className={cn(
				"flex min-h-0 bg-[radial-gradient(70%_90%_at_50%_62%,color-mix(in_srgb,var(--color-line)_85%,transparent),transparent)] bg-surface",
				className,
			)}
		>
			{some && (
				<span
					aria-hidden="true"
					className="grid min-w-0 flex-1 place-items-center py-10 pl-8"
				>
					<TeamCrest
						id={club.id}
						name={club.name}
						className="max-h-[220px] size-full"
					/>
				</span>
			)}
			{people.length > 0 && (
				<div
					className="h-full shrink-0"
					style={{ width: some ? `${widthOf(people.length)}%` : "100%" }}
				>
					<TeamPhoto
						people={people}
						label={t("history.champions")}
						strip={mvp || finalMvp ? STRIP.best : STRIP.names}
						className="size-full"
					/>
				</div>
			)}
		</div>
	);
}

function awardOf(
	player: string,
	{ mvp, finalMvp }: Pick<ChampionTeam, "mvp" | "finalMvp">,
	period: "tournament" | "split",
) {
	if (player === mvp)
		return player === finalMvp ? (`${period}Final` as const) : period;
	return player === finalMvp ? "final" : null;
}

function Caption({
	player,
	award,
}: {
	player: PastPlayer;
	award: ReturnType<typeof awardOf>;
}) {
	const { t } = useTranslation();
	return (
		<>
			<span className="flex items-center gap-1.5">
				{award ? (
					<Award
						aria-hidden="true"
						size={18}
						strokeWidth={2.3}
						className="shrink-0 text-warn"
					/>
				) : (
					<span aria-hidden="true" className="inline-flex text-muted">
						<GameRoleIcon role={player.role} size={16} />
					</span>
				)}
				<b
					className={cn(
						"leading-tight",
						player.name.length > 9 ? "text-[13px]" : "text-[15px]",
					)}
				>
					{player.name}
				</b>
			</span>
			{award && (
				<span className="text-[13px] text-muted leading-tight">
					{t(`history.mvp.${award}`)}
				</span>
			)}
		</>
	);
}
