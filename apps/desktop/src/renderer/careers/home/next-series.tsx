import type { CareerOverview, Role } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { LeagueLogo } from "../../assets/league-logo";
import {
	competitionLogoId,
	competitionName,
	dayDate,
	isInternational,
	stageLabel,
	stageRowOf,
} from "../../competition/names";
import type { SeasonOverview } from "../../competition/season";
import { whereText } from "../../competition/team/team-text";
import { CoreErrorMessage } from "../../core";
import { PlayerPortrait } from "../../draft/board/player-card";
import { TeamCrest } from "../../draft/team-crest";
import { capitalize } from "../objective-text";
import { startersOf } from "../starters";
import type { ProfileRead } from "./home-data";
import { type HomeStandings, tableOf } from "./home-standings";
import { PlayedSeries } from "./played-series";
import { body, figure, opens } from "./section";

// The next series as a match poster (plan 14, I2; #1996): the user's side, the
// day and the rival's side, each with its five players and where it stands.

type Next = NonNullable<CareerOverview["next"]>;

/** Without alerts there is room for larger crests and faces. */
const SIZES = {
	roomy: {
		crest: "h-[clamp(84px,16vh,190px)] w-[clamp(100px,10vw,200px)]",
		face: "h-[clamp(84px,16vh,180px)]",
		column: "basis-[clamp(66px,6vw,116px)]",
	},
	tight: {
		crest: "h-[clamp(68px,12vh,140px)] w-[clamp(84px,8.4vw,170px)]",
		face: "h-[clamp(50px,8.4vh,98px)]",
		column: "basis-[clamp(66px,6vw,112px)]",
	},
} as const;
export type HeroSize = keyof typeof SIZES;

export const heroPanel = "bg-panel p-[clamp(12px,2.1vh,28px)]";

interface HeroProps {
	home: CareerOverview;
	season: SeasonOverview;
	standings: HomeStandings;
	/** Where each side stands in the world. */
	places: { mine: number | undefined; rival: number | undefined };
	mine: ProfileRead;
	rival: ProfileRead;
	size: HeroSize;
	teamName: (id: string) => string;
	onOpen: (team: string) => void;
}

export function NextSeries(props: HeroProps) {
	const { t } = useTranslation();
	const { home, season, teamName } = props;
	const { next, team } = home;
	const title = useId();
	const where = (series: { competition: string; stage: string }) =>
		whereText(t, season, series);
	const shared = { year: home.year, where, teamName };
	return (
		<section
			aria-labelledby={title}
			className={cn(
				heroPanel,
				// Its faces give up height when the board needs it (I3).
				"grid min-h-0 grid-rows-[minmax(0,1fr)] gap-3",
				next &&
					"grid-cols-[minmax(0,1fr)_clamp(130px,13vw,250px)_minmax(0,1fr)]",
			)}
		>
			<h2 id={title} className="sr-only">
				{t("career.home.next")}
			</h2>
			<Side {...props} id={team} profile={props.mine}>
				<PlayedSeries
					{...shared}
					label={t("career.home.recent")}
					series={home.recent}
					empty={t("career.home.noRecent")}
				/>
			</Side>
			{next ? (
				<>
					<When next={next} home={home} season={season} />
					{next.opponent ? (
						<Side {...props} id={next.opponent} profile={props.rival} away>
							<PlayedSeries
								{...shared}
								label={t("career.home.recentOf", {
									team: teamName(next.opponent),
								})}
								series={props.rival.data?.recent ?? []}
							/>
						</Side>
					) : (
						<p className="max-w-[14ch] self-center justify-self-end text-right font-bold font-display text-[clamp(22px,2.1vw,42px)] text-muted leading-tight tracking-[-0.03em]">
							{t("career.home.tbd")}
						</p>
					)}
				</>
			) : (
				<p className={body}>{t("career.home.noNext")}</p>
			)}
		</section>
	);
}

/** The day of the series, the closer the plainer: «Hoy», «Mañana» or its date. */
function When({
	next,
	home,
	season,
}: {
	next: Next;
	home: CareerOverview;
	season: SeasonOverview;
}) {
	const { t, i18n } = useTranslation();
	const days = next.day - (home.day ?? next.day);
	const date = dayDate(home.year, next.day, i18n.language);
	const left = capitalize(
		new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(
			days,
			"day",
		),
	);
	const [lead, detail] = days > 1 ? [date, left] : [left, date];
	const { split, stage } = stageLabel(t, stageRowOf(season, next));
	const name = competitionName(t, next.competition);
	return (
		<div className="grid content-center justify-items-center gap-[clamp(6px,1.1vh,14px)] text-center">
			<span aria-hidden="true">
				<LeagueLogo
					id={competitionLogoId(next.competition)}
					name={name}
					className="size-[clamp(34px,5.6vh,60px)]"
				/>
			</span>
			<b
				className={cn(
					// «Tomorrow» is wider than any date.
					lead.length > 7
						? "text-[clamp(20px,1.95vw,38px)]"
						: "text-[clamp(24px,2.5vw,48px)]",
					"text-action",
					figure,
				)}
			>
				{lead}
			</b>
			<div className={cn(body, "grid gap-1 leading-tight")}>
				<p>{detail}</p>
				<p className="text-muted">{[name, split].filter(Boolean).join(" ")}</p>
				<p className="text-muted">
					{[
						stage,
						next.bestOf && t("competition.bracket.bestOf", { n: next.bestOf }),
					]
						.filter(Boolean)
						.join(", ")}
				</p>
			</div>
		</div>
	);
}

function Side({
	home,
	season,
	standings,
	places,
	size,
	teamName,
	onOpen,
	id,
	profile,
	away = false,
	children,
}: HeroProps & {
	id: string;
	profile: ProfileRead;
	/** The rival's side mirrors the user's and opens its page. */
	away?: boolean;
	children: ReactNode;
}) {
	const { t, i18n } = useTranslation();
	const name = teamName(id);
	const { next } = home;
	const nameLines = cn(
		// A long name takes two lines, never an ellipsis.
		name.length > 12
			? "text-[clamp(20px,1.95vw,40px)]"
			: "text-[clamp(26px,2.7vw,54px)]",
		"line-clamp-2 font-bold font-display leading-[1.15] tracking-[-0.03em]",
	);
	return (
		<div
			className={cn(
				"flex min-h-0 min-w-0 flex-col gap-[clamp(9px,1.7vh,22px)]",
				away && "items-end",
			)}
		>
			<div
				className={cn(
					"relative flex max-w-full shrink-0 items-center gap-[clamp(12px,1.4vw,28px)]",
					away && "flex-row-reverse text-right has-[button:hover]:bg-surface",
				)}
			>
				<span aria-hidden="true" className="shrink-0">
					<TeamCrest id={id} name={name} className={SIZES[size].crest} />
				</span>
				<div className="grid min-w-0 gap-[clamp(6px,1.2vh,14px)]">
					{away && next ? (
						<button
							type="button"
							aria-label={t("career.home.nextLabel", {
								a: teamName(home.team),
								b: name,
								where: [
									whereText(t, season, next),
									next.bestOf &&
										t("competition.bracket.bestOf", { n: next.bestOf }),
								]
									.filter(Boolean)
									.join(", "),
								date: dayDate(home.year, next.day, i18n.language),
							})}
							onClick={() => onOpen(id)}
							className={cn(
								opens,
								"cursor-pointer text-right outline-none after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-action focus-visible:after:outline-offset-2",
							)}
						>
							<span className={nameLines}>{name}</span>
						</button>
					) : (
						<p className={nameLines}>{name}</p>
					)}
					<Places
						id={id}
						standings={standings}
						world={away ? places.rival : places.mine}
						away={away}
					/>
				</div>
			</div>
			{profile.error ? (
				<CoreErrorMessage error={profile.error} />
			) : (
				<ul
					aria-label={t("career.home.lineup", { team: name })}
					className={cn(
						"flex min-h-[46px] w-full gap-[clamp(4px,0.5vw,10px)]",
						away && "flex-row-reverse",
					)}
				>
					{startersOf(profile.data?.players).map((player) => (
						<li
							key={player.id}
							className={cn(
								// Five even columns that shrink together, whatever the names.
								"grid min-h-0 min-w-0 shrink grow-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] justify-items-center gap-1",
								SIZES[size].column,
							)}
						>
							<PlayerPortrait
								id={player.id}
								handle={player.handle}
								size={`${SIZES[size].face} max-h-full w-full`}
							/>
							<Handle player={player} />
						</li>
					))}
				</ul>
			)}
			{children}
		</div>
	);
}

/** A starter's role and name; a long name is smaller and, if cut, in the tooltip. */
function Handle({
	player: { handle, role },
}: {
	player: { handle: string; role: Role };
}) {
	const long = handle.length > 7;
	const name = (
		<span
			className={cn(
				"flex max-w-full items-center gap-0.5",
				long
					? "text-[clamp(11px,0.8vw,15px)]"
					: "text-[clamp(12px,0.85vw,16px)]",
				"leading-none",
			)}
		>
			<GameRoleIcon role={role} size={16} />
			<span className="truncate leading-tight">{handle}</span>
		</span>
	);
	return long ? <Tooltip content={handle}>{name}</Tooltip> : name;
}

/** Where a team stands in its table, once it has played, and in the world. */
function Places({
	id,
	standings,
	world,
	away,
}: {
	id: string;
	standings: HomeStandings;
	world: number | undefined;
	away: boolean;
}) {
	const { t } = useTranslation();
	const row = tableOf(standings.data, id).find(({ team }) => team === id);
	const table = () => {
		if (standings.data?.groups) return "group";
		return isInternational(standings.stage?.competition ?? "")
			? "event"
			: "league";
	};
	const stands = [
		...(row && row.seriesWins + row.seriesLosses > 0
			? [{ n: row.rank, of: table() } as const]
			: []),
		...(world ? [{ n: world, of: "world" } as const] : []),
	];
	if (!stands.length) return null;
	return (
		<ul
			className={cn(
				"flex flex-wrap gap-x-4 gap-y-1 text-[clamp(14px,1.05vw,19px)] text-muted leading-none",
				away && "justify-end",
			)}
		>
			{stands.map(({ n, of }) => (
				<li key={of}>
					<b className="text-text">{t("career.home.place", { n })}</b>{" "}
					{t(`career.home.placeIn.${of}`)}
				</li>
			))}
		</ul>
	);
}
