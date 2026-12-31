import {
	ROLES,
	type StaffId,
	type StaffPositions,
	type StaffPost,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Button } from "@rift-legends/ui-kit/components/button";
import { IconButton } from "@rift-legends/ui-kit/components/icon-button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { UserSearch } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CoreFact } from "../../shared/bridge";
import { useActiveSeason } from "../competition/active-season";
import { dayDate } from "../competition/names";
import { type SeasonHandle, useContentDatabase } from "../competition/season";
import { CoreErrorMessage } from "../core";
import { usePostHelp } from "../database/card/posts";
import { useStaffCard } from "../database/staff-dialog";
import {
	Level,
	levelIn,
	Photo,
	PostIcon,
	type Seat,
	type Slot,
	useTeamStaff,
} from "../database/staff-person";
import {
	KnownRole,
	type Member,
	type Staff,
	staffSlots,
} from "../database/staff-table";
import { Areas, EstimatedNote, Name } from "../database/team-staff";
import { useSearches, useStaffTerms } from "../market/market-data";
import { useSeasonYear } from "./career-session";
import { DirectorInstructions } from "./director-instructions";
import { useOpenOffers } from "./offers";
import { PostSelect } from "./post-select";
import { useSeasonCommand } from "./season-command";

// Carrera > Staff (plan 29, U6; #1441): who holds each post of the user's
// club, with the look of the team page's Staff view. Each choice is saved at
// once. Like that view, it does not say what a post improves: nothing in the
// game reads the staff yet. It tells when each contract ends, and an empty post
// leads to the candidates for it in the Market (hiring, U5; #1944).

export function StaffScreen() {
	const { t } = useTranslation();
	const { mine, data } = useActiveSeason();
	return (
		<section className="flex min-h-full flex-col gap-[clamp(10px,1.6vh,20px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			{mine && data ? (
				<ClubStaff key={mine} team={mine} season={data} />
			) : (
				<>
					<Heading />
					<p>{t("career.squad.noTeam")}</p>
				</>
			)}
		</section>
	);
}

function Heading() {
	const { t } = useTranslation();
	return (
		<h1 className="font-bold font-display text-[clamp(24px,2.1vw,40px)] uppercase leading-none tracking-heading">
			{t("shell.nav.staff")}
		</h1>
	);
}

/** The post as the command names it; an analyst's is their place in the list. */
function postOf({ role, position }: Slot, analyst: number): StaffPost {
	if (role === "analyst") return { role, slot: analyst as 0 | 1 | 2 };
	if (role === "positionalCoach")
		return { role, position: position ?? ROLES[0] };
	return { role };
}

type Assigned = { before: StaffPositions; after: StaffPositions };
const isAssigned = (fact: CoreFact): fact is CoreFact & Assigned =>
	fact.type === "staff.assigned";

/** What a change did: who took the post, what is empty now and who is out. */
function changeText(
	{ before, after }: Assigned,
	person: StaffId | null,
	members: readonly Member[],
	t: Translate,
): string {
	const name = (id: StaffId) =>
		members.find((member) => member.id === id)?.name ?? id;
	const seats = (posts: StaffPositions) =>
		staffSlots(posts, t).flatMap(({ id, ...slot }) =>
			id ? [{ ...slot, id }] : [],
		);
	const was = seats(before);
	const is = seats(after);
	// The places of the analysts are all the same post.
	const post = ({ role, label }: Omit<Slot, "id">) =>
		role === "analyst" ? t("staff.role.analyst") : label;
	const taken = is.find(({ id }) => id === person);
	const out = was.find(({ id }) => !is.some((seat) => seat.id === id));
	const left = person ? was.find(({ id }) => id === person) : out;
	const vacated =
		left?.role === "analyst" && is.some(({ role }) => role === "analyst")
			? undefined
			: left;
	return [
		person &&
			taken &&
			t("staff.moved", { name: name(person), post: post(taken) }),
		vacated && t("staff.vacated", { post: post(vacated) }),
		out && t("staff.out", { name: name(out.id) }),
	]
		.filter(Boolean)
		.join(" ");
}

function ClubStaff({ team, season }: { team: string; season: SeasonHandle }) {
	const { data, error, isFetching } = useContentDatabase(season.sessionId);
	const { t } = useTranslation();
	if (data?.staff)
		return (
			<Posts
				team={team}
				season={season}
				database={data}
				staff={data.staff}
				updating={isFetching}
			/>
		);
	return (
		<>
			<Heading />
			{error ? (
				<CoreErrorMessage error={error} />
			) : data ? (
				<NoStaff />
			) : (
				<p role="status">{t("draft.loading")}</p>
			)}
		</>
	);
}

function NoStaff() {
	const { t } = useTranslation();
	return <p className="bg-panel p-4 text-muted">{t("staff.none")}</p>;
}

type OnStaff = (person: Member, trigger: HTMLElement) => void;

/** The last season of someone's contract, once the market tells it. */
function useContractEnds() {
	const { terms } = useStaffTerms();
	return (person: Member) =>
		terms.find(({ staff }) => staff === person.id)?.contract?.untilSeason;
}

function Posts({
	team,
	season,
	database,
	staff,
	updating,
}: {
	team: string;
	season: SeasonHandle;
	database: NonNullable<ReturnType<typeof useContentDatabase>["data"]>;
	staff: Staff;
	/** The posts are being read again: those on screen may be old. */
	updating: boolean;
}) {
	const { t } = useTranslation();
	const { members, openStaff, staffCard } = useStaffCard(database);
	const { people } = useTeamStaff({
		team,
		members,
		positions: staff.positions,
	});
	const help = usePostHelp(staff.weights);
	const endOf = useContractEnds();
	const { send, sending, error } = useSeasonCommand(season);
	const [change, setChange] = useState("");
	// While the career plays, the core only takes the days it plays.
	const locked = useOpenOffers() === null;
	const busy = sending || updating;
	const analysts = staff.positions[team]?.analysts.length ?? 0;

	async function assign(slot: Slot, person: StaffId | null) {
		if (busy) return;
		setChange("");
		const facts = await send({
			kind: "staff.assign",
			payload: {
				team,
				// A new analyst takes the first free place.
				post: postOf(
					slot,
					slot.id
						? (staff.positions[team]?.analysts.indexOf(slot.id) ?? 0)
						: analysts,
				),
				person,
				swap: false,
			},
		});
		const assigned = facts?.find(isAssigned);
		if (assigned) setChange(changeText(assigned, person, members, t));
	}

	if (!people.length)
		return (
			<>
				<Heading />
				<NoStaff />
			</>
		);

	const seats = staffSlots(staff.positions[team], t)
		// The analysts close any gap, so only their first free place is offered.
		.filter(
			({ role, id }, i, all) =>
				role !== "analyst" ||
				id ||
				all[i - 1]?.role !== "analyst" ||
				all[i - 1]?.id,
		)
		.map((slot) => ({
			slot,
			person: people.find(({ person }) => person.id === slot.id)?.person,
		}));
	const post = (seat: (typeof seats)[number]): PostProps => ({
		...seat,
		tool: seat.slot.role === "sportingDirector" && seat.person && (
			<DirectorInstructions
				person={seat.person.id}
				busy={busy || locked}
				send={send}
				onSaved={setChange}
			/>
		),
		help: help(seat.slot.role),
		until: seat.person && endOf(seat.person),
		onStaff: openStaff,
		away: seat.person && <Away person={seat.person.id} />,
		select: (className) => (
			<PostSelect
				slot={seat.slot}
				people={people}
				disabled={locked}
				readOnly={busy}
				className={className}
				onChange={(person) => void assign(seat.slot, person)}
			/>
		),
	});
	const [head, ...rest] = seats;
	return (
		<>
			<header className="flex min-h-[clamp(40px,4.8vh,52px)] items-center gap-[clamp(16px,2vw,36px)]">
				<Heading />
				<div className="min-w-0 text-[clamp(13px,1.9vh,16px)] leading-snug">
					<p className="text-muted">
						{t(locked ? "staff.locked" : "staff.saved")}
					</p>
					<p role="status" className="font-semibold">
						{change}
					</p>
					{error && <CoreErrorMessage error={error} />}
				</div>
			</header>
			<div className="relative grid shrink-0 grid-cols-[minmax(0,0.62fr)_minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
				{head && <HeadCoachPost {...post(head)} />}
				<div className="flex min-w-0 flex-col gap-[clamp(10px,1.7vh,20px)]">
					<ul className="m-0 flex list-none flex-col gap-1.5 p-0">
						{rest
							.filter(({ slot }) => !slot.position)
							.map((seat) => (
								<PostRow key={seat.slot.label} {...post(seat)} />
							))}
					</ul>
					<Group title={t("staff.positionCoaches")} className="grid-cols-2">
						{rest
							.filter(({ slot }) => slot.position)
							.map((seat) => (
								<PostRow key={seat.slot.label} {...post(seat)} small />
							))}
					</Group>
					<Unassigned
						people={people.filter(({ slot }) => !slot)}
						endOf={endOf}
						onStaff={openStaff}
					/>
					<EstimatedNote people={people} />
				</div>
			</div>
			{staffCard}
		</>
	);
}

type PostProps = {
	slot: Slot;
	person: Member | undefined;
	/** Which attributes count in the post. */
	help: string;
	/** The last season of their contract. */
	until: number | undefined;
	onStaff: OnStaff;
	/** That they are out on a search, if they are. */
	away: ReactNode;
	select: (className: string) => ReactNode;
	/** What else is done with who has it. */
	tool?: ReactNode;
};

/** Out on a search, their post does nothing (plan 58, E2). */
function Away({ person }: { person: StaffId }) {
	const { t, i18n } = useTranslation();
	const year = useSeasonYear() ?? 0;
	const search = useSearches().data?.running.find(
		(own) => own.person === person,
	);
	if (!search) return null;
	return (
		<Tooltip
			content={t("staff.searching", {
				role: t(`market.role.${search.need.role}`),
			})}
		>
			<span className="mt-1 block truncate text-[13px] text-warn leading-tight">
				{t("market.search.back", {
					date: dayDate(year, search.until, i18n.language),
				})}
			</span>
		</Tooltip>
	);
}

/** Their level and, under it, the year their contract ends. */
function LevelAndEnd({
	value,
	until,
	className,
}: {
	value: number;
	until: number | undefined;
	className: string;
}) {
	return (
		<span className="grid shrink-0 justify-items-end gap-1">
			<Level value={value} className={className} />
			{until !== undefined && <End year={until} />}
		</span>
	);
}

/** It stands out when it is this season. */
function End({ year }: { year: number }) {
	const { t } = useTranslation();
	const isNow = year === useSeasonYear();
	const said = isNow ? t("contract.ends") : t("contract.until", { year });
	return (
		<Tooltip heading={t("card.contract")} content={said}>
			<span
				className={cn(
					"text-[13px] tabular-nums leading-none",
					isNow ? "font-semibold text-warn" : "text-muted",
				)}
			>
				<span aria-hidden="true">{year}</span>
				<span className="sr-only">{said}</span>
			</span>
		</Tooltip>
	);
}

/** To the Market, with everybody by how good they would be in the post. */
function Candidates({
	slot,
	small = false,
}: {
	slot: Slot;
	small?: boolean | undefined;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const label = t("staff.candidatesFor", { post: slot.label });
	const open = () =>
		void navigate({
			to: "/carrera/mercado",
			search: { view: "staff", post: slot.role },
		});
	if (small)
		return (
			<IconButton
				label={label}
				icon={UserSearch}
				onClick={open}
				className="shrink-0"
			/>
		);
	return (
		<Button
			variant="secondary"
			aria-label={label}
			onClick={open}
			className="shrink-0 whitespace-nowrap px-3 py-[clamp(5px,0.9vh,10px)] text-[14px]"
		>
			{t("staff.candidates")}
		</Button>
	);
}

const boxOf = (person: Member | undefined) =>
	cn(
		"rounded-control border",
		person ? "border-transparent bg-panel" : "border-line",
	);

function PostName({
	slot,
	help,
	short,
}: {
	slot: Slot;
	help: string;
	short?: boolean | undefined;
}) {
	const { t } = useTranslation();
	return (
		<Tooltip heading={slot.label} content={help}>
			<span className="flex min-w-0 items-center gap-1.5">
				<PostIcon post={slot.role} position={slot.position} />
				<span className="truncate">
					{short && slot.position
						? t(`market.role.${slot.position}`)
						: slot.label}
				</span>
			</span>
		</Tooltip>
	);
}

/** The portrait, which opens the card; an empty frame without anyone. */
function CardPhoto({
	person,
	size,
	onStaff,
}: {
	person: Member | undefined;
	size: string;
	onStaff: OnStaff;
}) {
	const { t } = useTranslation();
	if (!person)
		return (
			<span
				aria-hidden="true"
				className={`${size} block shrink-0 border border-line border-dashed`}
			/>
		);
	const label = t("staff.label", { handle: person.name });
	return (
		<Tooltip content={label}>
			<button
				type="button"
				aria-label={label}
				onClick={(event) => onStaff(person, event.currentTarget)}
				className="press shrink-0 cursor-pointer outline-offset-0 hover:outline-2 hover:outline-muted focus-visible:outline-2 focus-visible:outline-action"
			>
				<Photo person={person} size={size} />
			</button>
		</Tooltip>
	);
}

function HeadCoachPost({
	slot,
	person,
	help,
	until,
	onStaff,
	select,
}: PostProps) {
	return (
		<section
			className={`${boxOf(person)} flex flex-col gap-[clamp(12px,2vh,24px)] p-[clamp(16px,1.6vw,28px)]`}
		>
			<h2 className="font-semibold text-[clamp(15px,1.9vh,20px)]">
				<PostName slot={slot} help={help} />
			</h2>
			<div className="flex items-end justify-between gap-4">
				<CardPhoto
					person={person}
					onStaff={onStaff}
					size="h-[clamp(130px,24vh,300px)] w-[clamp(104px,19.2vh,240px)]"
				/>
				{person ? (
					<LevelAndEnd
						value={levelIn({ person, slot })}
						until={until}
						className="font-bold font-display text-[clamp(56px,10.5vh,108px)]"
					/>
				) : (
					<Candidates slot={slot} />
				)}
			</div>
			{select(
				"w-full px-3 py-[clamp(6px,1vh,12px)] font-bold font-display text-[clamp(19px,3.1vh,32px)]",
			)}
			{person && (
				<Areas
					person={person}
					className="flex w-full flex-col gap-[clamp(6px,1.3vh,16px)] text-[clamp(14px,1.9vh,20px)]"
				/>
			)}
		</section>
	);
}

/** A post in one line; `small` for the five coaches, two to a line. */
function PostRow({
	slot,
	person,
	help,
	until,
	onStaff,
	away,
	select,
	tool,
	small,
}: PostProps & { small?: boolean }) {
	return (
		<li
			className={cn(
				boxOf(person),
				"flex min-w-0 items-center",
				small
					? "h-[clamp(44px,6.4vh,70px)] gap-2 px-2"
					: "h-[clamp(51px,7.1vh,92px)] gap-3 px-3",
			)}
		>
			<CardPhoto
				person={person}
				onStaff={onStaff}
				size={
					small
						? "h-[clamp(35px,5.2vh,58px)] w-[clamp(28px,4.2vh,46px)]"
						: "h-[clamp(40px,6.4vh,74px)] w-[clamp(32px,5.1vh,59px)]"
				}
			/>
			<span
				className={cn(
					"shrink-0",
					small
						? "w-[clamp(70px,5.5vw,110px)] text-[clamp(13px,1.7vh,16px)]"
						: "w-[clamp(136px,13vw,230px)] text-[clamp(14px,1.8vh,18px)]",
				)}
			>
				<PostName slot={slot} help={help} short={small} />
				{away}
			</span>
			{select(
				small
					? "flex-1 gap-1 px-1.5 text-[clamp(13px,1.7vh,17px)]"
					: "flex-1 px-3 py-[clamp(5px,0.9vh,10px)] font-semibold text-[clamp(15px,2vh,20px)]",
			)}
			{tool}
			<span
				className={cn(
					"flex shrink-0 justify-end",
					small
						? "min-w-[clamp(34px,3vw,54px)]"
						: "min-w-[clamp(44px,4.2vw,72px)]",
				)}
			>
				{!person && <Candidates slot={slot} small={small} />}
				{person && (
					<LevelAndEnd
						until={until}
						value={levelIn({ person, slot })}
						className={cn(
							"font-bold font-display",
							small
								? "text-[clamp(18px,2.9vh,28px)]"
								: "text-[clamp(22px,3.6vh,36px)]",
						)}
					/>
				)}
			</span>
		</li>
	);
}

/** A titled grid of small boxes. */
function Group({
	title,
	className,
	children,
}: {
	title: string;
	className: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section>
			<h2 id={id} className="mb-1.5 font-bold text-[15px]">
				{title}
			</h2>
			<ul
				aria-labelledby={id}
				className={`m-0 grid list-none gap-2 p-0 ${className}`}
			>
				{children}
			</ul>
		</section>
	);
}

/** Who has no post, with the role they are known for and their level in it. */
function Unassigned({
	people,
	endOf,
	onStaff,
}: {
	people: readonly Seat[];
	endOf: ReturnType<typeof useContractEnds>;
	onStaff: OnStaff;
}) {
	const { t } = useTranslation();
	if (!people.length)
		return <p className="text-[14px] text-muted">{t("staff.allPlaced")}</p>;
	return (
		<Group
			title={t("staff.unassigned")}
			className="grid-cols-[repeat(auto-fill,minmax(max(230px,15vw),1fr))]"
		>
			{people.map((seat) => (
				<li
					key={seat.person.id}
					className="flex min-w-0 items-center gap-2 rounded-control bg-panel p-2"
				>
					<CardPhoto
						person={seat.person}
						onStaff={onStaff}
						size="h-[clamp(36px,5.4vh,72px)] w-[clamp(29px,4.3vh,58px)]"
					/>
					<span className="min-w-0 flex-1">
						<Name person={seat.person} className="font-semibold text-[15px]" />
						<span className="block truncate text-[13px] text-muted">
							<KnownRole member={seat.person} />
						</span>
					</span>
					<LevelAndEnd
						until={endOf(seat.person)}
						value={levelIn(seat)}
						className="font-bold font-display text-[clamp(18px,2.9vh,28px)]"
					/>
				</li>
			))}
		</Group>
	);
}
