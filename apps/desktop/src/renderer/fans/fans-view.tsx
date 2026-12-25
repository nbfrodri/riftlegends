import type { CareerClubFans } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { competitionLogoId, competitionName } from "../competition/names";
import { CoreErrorMessage } from "../core";
import { PersonPhoto } from "../database/card/person-photo";
import { TeamCrest } from "../draft/team-crest";
import { useMoney } from "../money";
import { WeightBlocks } from "../weight-blocks";
import {
	type FansText,
	type Moved,
	type Reason,
	toneOf,
	useClubFans,
	useFansText,
} from "./club-fans";
import { FansChange, MoneyLines } from "./fans-marks";
import { FanMark, Stand, StandCrests } from "./stand";

// Carrera > Finanzas > Afición (plan 30, U1; #2018): the stand of the league
// and, under it, what moved the fans of the club this year.

export function FansView({
	sessionId,
	team,
}: {
	sessionId: number;
	team: string;
}) {
	const { t } = useTranslation();
	const { data, error } = useClubFans(sessionId, team);
	if (error) return <CoreErrorMessage error={error} />;
	if (!data) return <p role="status">{t("draft.loading")}</p>;
	return <Fans sessionId={sessionId} fans={data} />;
}

const display = "font-bold font-display leading-none tracking-[-0.03em]";

function Fans({
	sessionId,
	fans,
}: {
	sessionId: number;
	fans: CareerClubFans;
}) {
	const { t } = useTranslation();
	const text = useFansText(sessionId, fans);
	const { moved } = fans;
	const came = moved?.change.fans ?? 0;
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-[clamp(10px,1.8vh,22px)]">
			<div className="relative mx-auto min-h-0 w-full max-w-[calc((100vh-200px)*2.2)] flex-1">
				<div
					role="img"
					aria-label={text.spoken}
					data-testid="stand"
					className="absolute inset-0"
				>
					<Stand fans={fans} size="big" className="size-full" />
				</div>
				<StandCrests
					fans={fans}
					text={text}
					className="absolute inset-0 size-full"
				/>
				<div className="pointer-events-none absolute inset-x-0 bottom-0 grid justify-items-center gap-[clamp(6px,1.4vh,16px)] pb-[1.5%]">
					<p className="flex items-center gap-[0.6em] text-[clamp(26px,2.7vw,52px)]">
						<span className={cn(display, "whitespace-nowrap")}>{text.big}</span>
						<FansChange
							text={text}
							size={28}
							className="font-display text-[0.62em]"
						/>
					</p>
					<p className="text-[clamp(15px,1.25vw,24px)] text-muted leading-none">
						{t("career.fans.inLeague", { league: text.league })}
					</p>
					{came !== 0 && (
						<p className="mt-1 flex items-center gap-2 text-[clamp(13px,1vw,18px)] text-muted leading-none">
							<FanMark up={came > 0} className="h-4 w-3.5" />
							{t(came > 0 ? "career.fans.new" : "career.fans.gone")}
						</p>
					)}
				</div>
			</div>
			{moved ? (
				<Reasons fans={fans} moved={moved} text={text} />
			) : (
				<p className="bg-panel px-5 py-4 text-center text-[clamp(15px,1.15vw,20px)]">
					{t("career.fans.firstYear")}
				</p>
			)}
		</div>
	);
}

/** What moved the fans, the largest first, and what it is in money. */
function Reasons({
	fans,
	moved,
	text,
}: {
	fans: CareerClubFans;
	moved: Moved;
	text: FansText;
}) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const total = moved.change.fans + moved.change.sponsorship;
	return (
		<ul
			aria-label={t("career.fans.title")}
			className="grid shrink-0 auto-cols-fr grid-flow-col gap-[2px]"
		>
			{moved.reasons
				.filter(({ weight }) => weight > 0)
				.map((reason) => (
					<ReasonCell
						key={reason.key}
						reason={reason}
						text={text}
						picture={
							<Picture reason={reason} fans={fans} moved={moved} text={text} />
						}
					/>
				))}
			<li className="grid min-w-0">
				<Tooltip
					heading={t("career.fans.income")}
					content={text.exact(total)}
					extra={<MoneyLines text={text} />}
				>
					<div
						role="img"
						aria-label={[
							`${t("career.fans.income")}: ${text.exact(total)}`,
							...[...text.reasonLines, ...text.changeLines].map(
								({ label, text }) => `${label}: ${text}`,
							),
						].join(". ")}
						// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
						tabIndex={0}
						className="grid min-w-0 content-center gap-1.5 bg-surface px-5"
					>
						<span
							className={cn(
								display,
								"whitespace-nowrap text-[clamp(20px,1.8vw,32px)]",
								toneOf(total),
							)}
						>
							{text.signed(total)}
						</span>
						<span className="text-[clamp(13px,1vw,17px)] text-muted leading-tight">
							{t("career.fans.thisYear", { total: short(fans.income) })}
						</span>
					</div>
				</Tooltip>
			</li>
		</ul>
	);
}

function ReasonCell({
	reason,
	text,
	picture,
}: {
	reason: Reason;
	text: FansText;
	picture: ReactNode;
}) {
	const { t } = useTranslation();
	const title = text.titleOf(reason);
	const note = `${text.noteOf(reason)}: ${text.exact(reason.amount)}`;
	const who = text.whoOf(reason);
	return (
		<li className="grid min-w-0">
			<Tooltip
				heading={title}
				content={note}
				extra={
					who.length > 0
						? who.map((line) => (
								<span key={line} className="mt-1 block text-muted">
									{line}
								</span>
							))
						: undefined
				}
			>
				<div
					role="img"
					aria-label={[title, note, ...who].join(". ")}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard opens its breakdown.
					tabIndex={0}
					className="flex min-w-0 items-center gap-4 bg-panel px-4 py-[clamp(8px,1.4vh,16px)]"
				>
					{picture}
					<span className="grid min-w-0 gap-2.5">
						<span className="font-semibold text-[clamp(14px,1.1vw,19px)] leading-tight">
							{/* The picture already says the place. */}
							{reason.key === "result"
								? t("career.fans.reason.inLeague")
								: title}
						</span>
						<WeightBlocks
							weight={reason.weight}
							up={reason.amount > 0}
							size="h-[7px] w-[22px]"
							off="bg-line"
						/>
					</span>
				</div>
			</Tooltip>
		</li>
	);
}

/** What a reason looks like: a place, trophies, a face or a crest. */
function Picture({
	reason: { key },
	fans,
	moved,
	text,
}: {
	reason: Reason;
	fans: CareerClubFans;
	moved: Moved;
	text: FansText;
}) {
	const { t } = useTranslation();
	const box = "grid size-16 shrink-0 place-items-center";
	const logo = (id: string, size: string) => (
		<LeagueLogo
			key={id}
			id={competitionLogoId(id)}
			name={competitionName(t, id)}
			className={size}
		/>
	);
	if (key === "titles") {
		const shown = [...moved.titles, ...moved.lostFinals].slice(0, 4);
		return (
			<span className={cn(box, shown.length > 1 && "grid-cols-2")}>
				{shown.map((id) =>
					logo(id, shown.length > 1 ? "size-[29px]" : "size-12"),
				)}
			</span>
		);
	}
	if (key === "squad") {
		const [face] = text.playersOf(moved.squad);
		return (
			<span className={cn(box, "relative overflow-hidden bg-surface")}>
				{face && (
					<PersonPhoto
						person={{
							id: face.id,
							handle: face.handle,
							team: fans.team,
							teamName: text.clubName(fans.team),
						}}
						kind="player"
						className="absolute inset-0 size-full"
					/>
				)}
			</span>
		);
	}
	const [rival] = moved.rivals;
	if (key === "rivals" && rival)
		return (
			<span className={box}>
				<TeamCrest
					id={rival.team}
					name={text.clubName(rival.team)}
					className="size-[50px]"
				/>
			</span>
		);
	return (
		<span className={cn(box, display, "text-[33px]")}>
			{text.finish || logo(fans.league, "size-12")}
		</span>
	);
}
