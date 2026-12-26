import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, Scale } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import { competitionLogoId, competitionName } from "../../competition/names";
import { TeamCrest } from "../../draft/team-crest";
import {
	type Ask,
	asksOf,
	type Club,
	groupByAsks,
	type League,
} from "./club-asks";

// The clubs of a league as a staircase over what their boards ask (#2007).

export function ClubLadder({
	league,
	club,
	rival,
	pick,
	invalid,
}: {
	league: League;
	club: Club;
	/** With one, the ladder chooses it and the own club stays put. */
	rival: Club | undefined;
	pick: (club: string) => void;
	/** The career does not know the chosen club. */
	invalid: boolean;
}) {
	const { t, i18n } = useTranslation();
	const group = useId();
	const leagueName = competitionName(t, league.id);
	const places = league.teams.map(({ worldPlace }) => worldPlace);
	const first = Math.min(...places);
	const last = Math.max(...places);
	/** From 0, the last of the league in the world, to 1, its first. */
	const rise = ({ worldPlace }: Club) =>
		last === first ? 1 : (last - worldPlace) / (last - first);
	const demands = groupByAsks(league.teams, ({ objectives }) =>
		asksOf(t, i18n.language, objectives),
	);
	return (
		<div className="grid flex-[1_0_auto] grid-cols-[92px_minmax(0,1fr)] grid-rows-[1fr] gap-x-3">
			<div className="flex flex-col justify-between text-[13px] text-muted leading-tight">
				<Tooltip
					focusable
					content={t("newCareer.placeWhy", { league: leagueName })}
				>
					<p className="mt-auto mb-2">{t("newCareer.place")}</p>
				</Tooltip>
				<p aria-hidden="true" className="flex h-[38px] items-center">
					{t("newCareer.board")}
				</p>
			</div>
			<div
				role="radiogroup"
				aria-label={t("career.picker.teams", { league: leagueName })}
				aria-describedby={invalid ? `${group}-error` : undefined}
				className="grid gap-1.5 [--crest:clamp(36px,5.4vh,80px)] [--low:clamp(26px,2.6vh,38px)]"
				style={{
					gridTemplateColumns: demands
						.map(({ clubs }) => `minmax(0,${clubs.length}fr)`)
						.join(" "),
				}}
			>
				{demands.map(({ key, asks, clubs }, index) => (
					<div key={key} className="flex min-w-0 flex-col">
						<div className="grid min-h-[calc(var(--crest)+clamp(34px,6vh,74px)+var(--low)+8px)] flex-1 auto-cols-fr grid-flow-col gap-1">
							{clubs.map((option) => (
								<Step
									key={option.id}
									group={group}
									demand={`${group}-asks-${index}`}
									club={option}
									mark={
										option.id === club.id
											? "own"
											: option.id === rival?.id
												? "rival"
												: undefined
									}
									comparing={rival !== undefined}
									rise={rise(option)}
									pick={pick}
								/>
							))}
						</div>
						<Demand
							id={`${group}-asks-${index}`}
							asks={asks}
							lit={clubs.some(({ id }) => id === club.id || id === rival?.id)}
						/>
					</div>
				))}
			</div>
			{invalid && (
				<p
					id={`${group}-error`}
					className="col-start-2 mt-1 text-[13px] text-bad"
				>
					{t("career.picker.invalidTeam")}
				</p>
			)}
		</div>
	);
}

/** A club on its step. The crest stands above it, so the step can be filled. */
function Step({
	group,
	demand,
	club,
	mark,
	comparing,
	rise,
	pick,
}: {
	group: string;
	/** The id of what its board asks. */
	demand: string;
	club: Club;
	mark: "own" | "rival" | undefined;
	comparing: boolean;
	rise: number;
	pick: (club: string) => void;
}) {
	const { t } = useTranslation();
	const place = t("career.home.place", { n: club.worldPlace });
	const own = mark === "own";
	const fixed = comparing && own;
	return (
		<Tooltip
			content={
				comparing && !own
					? t("newCareer.compareWith", { team: club.name })
					: club.name
			}
		>
			<label
				className={cn(
					"group relative flex min-w-0 flex-col justify-end",
					fixed ? "cursor-default" : "press cursor-pointer",
				)}
			>
				<input
					type="radio"
					name={group}
					value={club.id}
					checked={comparing ? mark === "rival" : own}
					disabled={fixed}
					aria-label={`${club.name}, ${place} ${t("career.home.placeIn.world")}`}
					aria-describedby={demand}
					onChange={() => pick(club.id)}
					className="absolute size-px opacity-0"
				/>
				<TeamCrest
					id={club.id}
					name={club.name}
					className="mx-auto mb-1.5 h-(--crest) w-[min(max(62px,var(--crest)),90%)] shrink-0"
				/>
				<span
					className={cn(
						"flex shrink-0 items-start justify-center gap-1.5 border pt-[5px] font-bold font-display text-[clamp(15px,1.9vh,28px)] leading-none tracking-[-0.03em]",
						own && "border-action bg-action text-on-action",
						mark === "rival" && "border-action bg-canvas text-action",
						!mark && "border-transparent bg-surface group-hover:bg-line",
						"group-has-focus-visible:outline-2 group-has-focus-visible:outline-action group-has-focus-visible:outline-offset-2",
					)}
					style={{
						height: `calc(var(--low) + (100% - var(--crest) - var(--low) - 8px) * ${rise})`,
					}}
				>
					{own && <Check size={15} strokeWidth={3} aria-hidden="true" />}
					{mark === "rival" && <Scale size={15} aria-hidden="true" />}
					{place}
				</span>
			</label>
		</Tooltip>
	);
}

/** What a board asks, in short; whole, in the tooltip and read out. */
function Demand({
	id,
	asks,
	lit,
}: {
	id: string;
	asks: readonly Ask[];
	lit: boolean;
}) {
	const { t } = useTranslation();
	return (
		<>
			<Tooltip
				heading={t("newCareer.board")}
				extra={asks.map(({ key, sentence }) => (
					<span key={key} className="block">
						{sentence}
					</span>
				))}
			>
				<div
					aria-hidden="true"
					className={cn(
						"mt-1 flex h-[38px] items-center justify-center gap-x-4 px-1 text-[14px] leading-none",
						lit ? "bg-surface font-semibold text-text" : "bg-panel text-muted",
					)}
				>
					{asks.map(({ key, short, splits, events }) => (
						<span
							key={key}
							className="flex items-center gap-1.5 whitespace-nowrap"
						>
							{events.map((event) => (
								<LeagueLogo
									key={event}
									id={competitionLogoId(event)}
									name=""
									className="size-5"
								/>
							))}
							<span className="grid gap-[3px]">
								{short}
								{splits && (
									<span className="font-normal text-[12px] text-muted">
										{splits}
									</span>
								)}
							</span>
						</span>
					))}
				</div>
			</Tooltip>
			<span id={id} className="sr-only">
				{`${t("newCareer.board")}: ${asks.map(({ sentence }) => sentence).join(" ")}`}
			</span>
		</>
	);
}
