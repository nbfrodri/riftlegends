import {
	ROLES,
	type Role,
	STAFF_AREAS,
	STAFF_ATTRIBUTES,
	type StaffRole,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { areaAverage } from "../attribute-areas";
import { LevelBar } from "../draft/board/player-card";
import { CountryFlag } from "../draft/country-flag";
import { levelFill, levelOf } from "../level-scale";
import {
	Level,
	levelIn,
	Photo,
	PostIcon,
	type Seat,
	type Slot,
	type StaffProps,
	useTeamStaff,
} from "./staff-person";
import { KnownRole, type Member } from "./staff-table";

// The Staff view of the team page: the head coach first, the rest beside them
// and the position coaches in a strip of five.
//
// No post says yet what it improves: nothing in the game reads the staff. Each
// text comes with the issue that makes its system read it, listed in plan 29,
// «Qué se ve en el equipo».

type OnStaff = StaffProps["onStaff"];

function Name({
	person,
	flag = true,
	className,
}: {
	person: Member;
	flag?: boolean;
	className: string;
}) {
	return (
		<span className={`flex min-w-0 items-center gap-[0.4em] ${className}`}>
			<Tooltip content={person.name}>
				<span className="truncate">{person.name}</span>
			</Tooltip>{" "}
			{flag && (
				<CountryFlag
					country={person.nationality}
					className="h-[max(12px,0.6em)] w-[max(18px,0.9em)]"
				/>
			)}
		</span>
	);
}

/** The average of each of the five areas, with its bar. */
function Areas({ person, className }: { person: Member; className: string }) {
	const { t } = useTranslation();
	return (
		<span className={className}>
			{Object.entries(STAFF_AREAS).map(([area, attributes]) => {
				const value = areaAverage(person.attributes, attributes);
				return (
					<span key={area} className="block min-w-0">
						<span className="flex items-baseline justify-between gap-1">
							<span className="truncate text-muted">
								{t(`staff.area.${area as keyof typeof STAFF_AREAS}`)}
							</span>{" "}
							<Level value={value} className="font-semibold" />
						</span>
						<LevelBar
							slot="level-bar"
							value={value}
							fill={levelFill[levelOf(value)]}
							className="mt-1 h-1"
						/>
					</span>
				);
			})}
		</span>
	);
}

/** The Staff view of the team page. */
export function TeamStaff({ onStaff, ...staff }: StaffProps) {
	const { t } = useTranslation();
	const { people, open } = useTeamStaff(staff);
	if (!people.length)
		return <p className="bg-panel p-4 text-muted">{t("staff.none")}</p>;
	const head = people.find(({ slot }) => slot?.role === "headCoach");
	const coaches = people.filter(({ slot }) => slot?.position);
	const rest = people.filter(
		(seat) => seat !== head && !coaches.includes(seat),
	);
	return (
		<div className="grid max-h-[820px] min-h-0 flex-1 grid-cols-[minmax(0,0.62fr)_minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
			{head ? (
				<HeadCoach seat={head} onStaff={onStaff} />
			) : (
				<OpenPost post="headCoach">{t("staff.role.headCoach")}</OpenPost>
			)}
			<div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
				{rest.length > 0 && (
					<ul
						className="m-0 flex max-h-[calc(var(--people)*clamp(150px,30vh,320px))] list-none flex-col gap-2 p-0"
						style={
							{
								"--people": rest.length,
								flexGrow: 2 * rest.length,
							} as CSSProperties
						}
					>
						{rest.map((seat) => (
							<PersonRow key={seat.person.id} seat={seat} onStaff={onStaff} />
						))}
					</ul>
				)}
				<OpenPosts open={open} />
				<PositionCoaches seats={coaches} onStaff={onStaff} />
				{people.some(({ person }) =>
					STAFF_ATTRIBUTES.every((key) => person.estimated?.includes(key)),
				) && (
					<p className="text-right text-[13px] text-muted">
						{t("staff.estimated")}
					</p>
				)}
			</div>
		</div>
	);
}

function HeadCoach({ seat, onStaff }: { seat: Seat; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const { person } = seat;
	return (
		<button
			type="button"
			onClick={(event) => onStaff(person, event.currentTarget)}
			className="press flex min-h-0 cursor-pointer flex-col justify-between gap-3 rounded-control bg-panel p-[clamp(16px,1.7vw,28px)] text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
		>
			<span className="order-1 block w-full min-w-0">
				<Name
					person={person}
					className="font-bold font-display text-[clamp(24px,4.1vh,44px)] leading-tight tracking-heading"
				/>{" "}
				<span className="mt-1 flex items-center gap-2 text-[15px]">
					<PostIcon post="headCoach" />
					<span>{t("staff.role.headCoach")}</span>
				</span>
			</span>{" "}
			<span className="flex w-full flex-row-reverse items-end justify-between gap-4">
				<Level
					value={levelIn(seat)}
					className="font-bold font-display text-[clamp(56px,10.5vh,108px)]"
				/>
				<Photo
					person={person}
					size="h-[clamp(150px,27vh,320px)] w-[clamp(120px,21.6vh,256px)]"
				/>
			</span>{" "}
			<Areas
				person={person}
				className="order-2 flex w-full flex-col gap-[clamp(6px,1.3vh,14px)] text-[14px]"
			/>
		</button>
	);
}

/** One person per row, with the five areas once the row is tall enough. */
function PersonRow({ seat, onStaff }: { seat: Seat; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const { person, slot } = seat;
	return (
		<li className="min-h-[54px] flex-1 [container-type:size]">
			<button
				type="button"
				onClick={(event) => onStaff(person, event.currentTarget)}
				className="press flex h-full w-full cursor-pointer items-center gap-3 rounded-control bg-panel px-3 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
			>
				<Photo
					person={person}
					size="h-[min(80cqh,10.25vw)] w-[min(64cqh,8.2vw)]"
				/>
				<span className="flex min-w-0 flex-1 flex-col gap-[clamp(10px,12cqh,28px)]">
					<span className="flex items-center gap-3">
						<span className="min-w-0 flex-1">
							<Name
								person={person}
								className="font-semibold text-[clamp(16px,10cqh,24px)]"
							/>{" "}
							<span className="mt-0.5 flex items-center gap-1.5 text-[13px]">
								<PostIcon post={slot?.role} position={slot?.position} />
								<span className="truncate">
									{slot ? (
										t(`staff.role.${slot.role}`)
									) : (
										<>
											{`${t("staff.unassigned")}. ${t("staff.known")}: `}
											<KnownRole member={person} />
										</>
									)}
								</span>
							</span>
						</span>{" "}
						<Level
							value={levelIn(seat)}
							className="font-bold font-display text-[clamp(22px,3.6vh,34px)]"
						/>
					</span>{" "}
					<Areas
						person={person}
						className="hidden grid-cols-5 gap-2 text-[clamp(12px,0.95vw,14px)] [@container(min-height:96px)]:grid"
					/>
				</span>
			</button>
		</li>
	);
}

/** The place of a post nobody holds: an outline, with a vacant portrait if it is tall. */
function OpenPost({
	post,
	position,
	children,
}: {
	post: StaffRole;
	position?: Role | undefined;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const icon = <PostIcon post={post} position={position} />;
	return (
		<div className="h-full min-h-[54px] min-w-0 [container-type:size]">
			<div className="flex h-full flex-col justify-center gap-1 rounded-control border border-line px-3 text-[13px] text-muted [@container(min-height:110px)]:justify-between [@container(min-height:110px)]:py-3">
				<span
					aria-hidden="true"
					className="hidden h-[min(46cqh,112px)] w-[min(36.8cqh,90px)] items-center justify-center border border-line border-dashed [@container(min-height:110px)]:flex [&>*]:scale-150"
				>
					{icon}
				</span>
				<span className="flex min-w-0 flex-col gap-0.5">
					<span className="flex items-center gap-1.5 font-semibold text-[14px] text-text">
						<span className="contents [@container(min-height:110px)]:hidden">
							{icon}
						</span>
						<span className="truncate">{children}</span>
					</span>
					<span className="truncate">{t("staff.empty")}</span>
				</span>
			</div>
		</div>
	);
}

/** The open posts of the bench, one place per role. */
function OpenPosts({ open }: { open: readonly Slot[] }) {
	const { t } = useTranslation();
	const counts = new Map<StaffRole, number>();
	for (const { role } of open)
		if (role !== "headCoach" && role !== "positionalCoach")
			counts.set(role, (counts.get(role) ?? 0) + 1);
	if (!counts.size) return null;
	return (
		<ul className="m-0 grid min-h-[54px] flex-1 list-none auto-cols-fr grid-flow-col gap-2 p-0">
			{[...counts].map(([role, count]) => (
				<li key={role} className="min-w-0">
					<OpenPost post={role}>
						{t(`staff.role.${role}`)}
						{count > 1 && ` ×${count}`}
					</OpenPost>
				</li>
			))}
		</ul>
	);
}

/** The position coaches in one line, like the lineup they train. */
function PositionCoaches({
	seats,
	onStaff,
}: {
	seats: readonly Seat[];
	onStaff: OnStaff;
}) {
	const { t } = useTranslation();
	return (
		<section className="flex flex-1 flex-col">
			<h2 id="position-coaches" className="mt-1 mb-1.5 font-bold text-[15px]">
				{t("staff.positionCoaches")}
			</h2>
			<ul
				aria-labelledby="position-coaches"
				className="m-0 grid flex-1 list-none grid-cols-5 gap-2 p-0"
			>
				{ROLES.map((position) => {
					const seat = seats.find(({ slot }) => slot?.position === position);
					return (
						<li key={position} className="min-w-0">
							{seat ? (
								<PositionCoach seat={seat} onStaff={onStaff} />
							) : (
								<OpenPost post="positionalCoach" position={position}>
									{t(`market.role.${position}`)}
								</OpenPost>
							)}
						</li>
					);
				})}
			</ul>
		</section>
	);
}

function PositionCoach({ seat, onStaff }: { seat: Seat; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const { person, slot } = seat;
	return (
		<button
			type="button"
			onClick={(event) => onStaff(person, event.currentTarget)}
			className="press flex h-full w-full min-w-0 cursor-pointer flex-col justify-between gap-1 rounded-control bg-panel p-2 text-left hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
		>
			<span className="flex w-full flex-col-reverse gap-1">
				<Name
					person={person}
					flag={false}
					className="font-semibold text-[14px]"
				/>{" "}
				<span className="flex items-center gap-1.5 text-[13px]">
					<PostIcon post={slot?.role} position={slot?.position} />
					{slot?.position && t(`market.role.${slot.position}`)}
					<span className="ms-auto inline-flex">
						<CountryFlag country={person.nationality} />
					</span>
				</span>
			</span>{" "}
			<span className="flex w-full flex-row-reverse items-end justify-between">
				<Level
					value={levelIn(seat)}
					className="font-bold font-display text-[clamp(18px,2.9vh,28px)]"
				/>
				<Photo
					person={person}
					size="h-[clamp(40px,6vh,80px)] w-[clamp(32px,4.8vh,64px)]"
				/>
			</span>
		</button>
	);
}
