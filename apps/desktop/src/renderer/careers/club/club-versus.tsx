import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { Check, Scale } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../../assets/game-role-icon";
import { CountryFlag } from "../../draft/country-flag";
import { TeamCrest } from "../../draft/team-crest";
import type { Club, League } from "./club-asks";
import { PurseRow, usePurses } from "./club-money";
import { Face, HeadCoach, headCoachOf, OtherStaff } from "./club-people";
import { clubName, Place } from "./club-poster";

type Player = Club["starters"][number];

/** The chosen club face to face with another, post by post (#2007). */
export function ClubVersus({
	club,
	rival,
	leagues,
	next,
	onChoose,
}: {
	club: Club;
	rival: Club;
	/** The leagues of the two, whose richest clubs set the scale. */
	leagues: readonly League[];
	next: ReactNode;
	/** Makes the rival the chosen club. */
	onChoose: () => void;
}) {
	const { t } = useTranslation();
	const pursesOf = usePurses(leagues);
	const theirs = pursesOf(rival);
	return (
		<section
			aria-label={t("draft.match.faceToFace")}
			className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-[2px]"
		>
			<p role="status" className="sr-only">
				{t("newCareer.comparing", { team: club.name, rival: rival.name })}
			</p>
			<ul
				aria-label={t("newCareer.starters")}
				className="grid min-h-0 grid-cols-5 gap-2"
			>
				{club.starters.map((player) => {
					const other = rival.starters.find(({ role }) => role === player.role);
					return (
						other && (
							<Pair
								key={player.role}
								sides={[
									{ player, club },
									{ player: other, club: rival },
								]}
							/>
						)
					);
				})}
			</ul>
			<div className="grid grid-cols-[clamp(236px,19vw,400px)_minmax(0,1fr)_clamp(236px,19vw,400px)] items-center gap-4 bg-panel px-4 py-3">
				<Corner club={club} own>
					{next}
				</Corner>
				<dl className="grid gap-y-[clamp(12px,1.9vh,22px)]">
					<Row label={t("staff.role.headCoach")}>
						<Staff club={club} flip />
						<Staff club={rival} />
					</Row>
					{pursesOf(club).map((purse, index) => (
						<Row key={purse.key} label={purse.detail.label}>
							<Side club={club}>
								<PurseRow purse={purse} flip />
							</Side>
							<Side club={rival}>
								<PurseRow purse={theirs[index] ?? purse} flip={false} />
							</Side>
						</Row>
					))}
				</dl>
				<Corner club={rival}>
					<Button variant="secondary" onClick={onChoose}>
						{t("newCareer.choose")}
					</Button>
				</Corner>
			</div>
		</section>
	);
}

/** Two players of a post; read out as one sentence. */
function Pair({
	sides,
}: {
	sides: readonly [
		{ player: Player; club: Club },
		{ player: Player; club: Club },
	];
}) {
	const { t } = useTranslation();
	const [{ player: mine }, { player: other }] = sides;
	return (
		<li className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] bg-panel">
			<span className="sr-only">
				{t("newCareer.pair", {
					role: t(`draft.roles.role.${mine.role}`),
					player: mine.handle,
					level: mine.level,
					other: other.handle,
					otherLevel: other.level,
				})}
			</span>
			<div aria-hidden="true" className="grid min-h-0 grid-cols-2 gap-[2px]">
				{sides.map(({ player, club }) => (
					<div
						key={club.id}
						className="relative min-h-0 min-w-0 overflow-hidden bg-surface"
					>
						<Face
							person={{ id: player.id, name: player.handle }}
							club={club}
							className="absolute top-2 -left-[35%] h-full w-[170%] max-w-none"
						/>
					</div>
				))}
			</div>
			<div
				aria-hidden="true"
				className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-1 px-2 pt-1.5 pb-2 text-center"
			>
				<Score value={mine.level} best={mine.level >= other.level} />
				<GameRoleIcon role={mine.role} size={20} />
				<Score value={other.level} best={other.level >= mine.level} />
				<Handle player={mine} />
				<span />
				<Handle player={other} />
			</div>
		</li>
	);
}

const Score = ({ value, best }: { value: number; best: boolean }) => (
	<span
		className={cn(
			"font-display text-[clamp(26px,3.7vh,40px)] leading-none tracking-[-0.03em]",
			best ? "font-bold" : "text-muted",
		)}
	>
		{value}
	</span>
);

const Handle = ({ player }: { player: Player }) => (
	<span className="mt-1.5 flex min-w-0 items-center justify-center gap-1.5 text-[clamp(13px,1.6vh,17px)] leading-tight">
		<span className="truncate">{player.handle}</span>
		<CountryFlag
			country={player.nationality}
			className="h-[11px] w-4 shrink-0"
		/>
	</span>
);

/** What is compared, between the two sides. */
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
	<div className="grid grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)] items-center gap-x-3 [&>dd]:row-start-1">
		<dt className="col-start-2 row-start-1 text-center text-[13px] text-muted">
			{label}
		</dt>
		{children}
	</div>
);

/** One side of a row; its club is only read out, since the corner shows it. */
const Side = ({
	club,
	className,
	children,
}: {
	club: Club;
	className?: string;
	children: ReactNode;
}) => (
	<dd
		className={cn(
			"first-of-type:col-start-1 last-of-type:col-start-3",
			className,
		)}
	>
		<span className="sr-only">{club.name}: </span>
		{children}
	</dd>
);

/** The head coach and the rest of the staff, on their side of the label. */
function Staff({ club, flip = false }: { club: Club; flip?: boolean }) {
	const coach = headCoachOf(club);
	return (
		<Side
			club={club}
			className={cn(
				"flex min-w-0 items-center justify-between gap-3",
				flip && "flex-row-reverse",
			)}
		>
			{coach && (
				<HeadCoach person={coach} flip={flip} className="text-[14px]" />
			)}
			<OtherStaff club={club} />
		</Side>
	);
}

/** Whose side it is and what to do with it. */
function Corner({
	club,
	own = false,
	children,
}: {
	club: Club;
	own?: boolean;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const { length } = club.name;
	const Mark = own ? Check : Scale;
	return (
		<div className={cn("grid gap-2.5", !own && "text-right")}>
			<div
				className={cn("flex items-center gap-3", !own && "flex-row-reverse")}
			>
				<TeamCrest
					id={club.id}
					name={club.name}
					className="h-12 w-14 shrink-0"
				/>
				<div className="grid min-w-0 gap-1">
					<p
						className={cn(
							"flex items-center gap-1 font-semibold text-[13px] leading-none",
							own ? "text-action" : "flex-row-reverse text-muted",
						)}
					>
						<Mark size={14} strokeWidth={own ? 3 : 2} aria-hidden="true" />
						{t(own ? "newCareer.yours" : "newCareer.rival")}
					</p>
					<h2
						className={cn(
							clubName,
							length > 20
								? "text-[14px]"
								: length > 8
									? "text-[18px]"
									: "text-[24px]",
						)}
					>
						{club.name}
					</h2>
					<p className="text-[13px] text-muted leading-none">
						<Place n={club.worldPlace} /> {t("career.home.placeIn.world")}
					</p>
				</div>
			</div>
			<div className="grid [&>button]:h-9">{children}</div>
		</div>
	);
}
