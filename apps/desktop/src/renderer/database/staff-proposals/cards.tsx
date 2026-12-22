import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { Member } from "../staff-table";
import {
	areaValues,
	type Filled,
	isFilled,
	LevelNumber,
	Meter,
	PersonName,
	PostIcon,
	pressable,
	StaffFooter,
	StaffPhoto,
	type StaffViewProps,
	seatLevel,
	usePostName,
} from "./shared";

// Proposal A: a card per person. Up to four people, large cards with their
// profile; with more, small cards grouped by function.

const LARGE = 4;

export function StaffCards({ seats, unassigned, onStaff }: StaffViewProps) {
	const { t } = useTranslation();
	const filled = seats.filter(isFilled);
	const large = filled.length + unassigned.length <= LARGE;
	const of = (...roles: Filled["role"][]) =>
		filled.filter(({ role }) => roles.includes(role));
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
			{large ? (
				<ul className="m-0 grid max-h-[560px] min-h-0 flex-1 list-none auto-cols-[minmax(0,560px)] grid-flow-col gap-3 p-0">
					{filled.map((seat) => (
						<LargeCard
							key={seat.key}
							person={seat.person}
							seat={seat}
							onStaff={onStaff}
						/>
					))}
					{unassigned.map((person) => (
						<LargeCard key={person.id} person={person} onStaff={onStaff} />
					))}
				</ul>
			) : (
				<div className="grid grid-cols-6 gap-x-3 gap-y-4">
					<Group
						title={t("staff.group.lead")}
						span="col-span-2 grid-cols-2"
						seats={of("headCoach", "assistantCoach")}
						onStaff={onStaff}
					/>
					<Group
						title={t("staff.group.analysis")}
						span="col-span-3 grid-cols-3"
						seats={of("analyst")}
						onStaff={onStaff}
					/>
					<Group
						title={t("staff.group.mind")}
						span="col-span-1 grid-cols-1"
						seats={of("psychologist")}
						onStaff={onStaff}
					/>
					<Group
						title={t("staff.group.positions")}
						span="col-span-6 grid-cols-6"
						seats={of("positionalCoach")}
						onStaff={onStaff}
					/>
				</div>
			)}
			<StaffFooter
				seats={seats}
				people={[...filled.map(({ person }) => person), ...unassigned]}
			/>
		</div>
	);
}

type OnStaff = StaffViewProps["onStaff"];

function LargeCard({
	person,
	seat,
	onStaff,
}: {
	person: Member;
	/** Without one, the person holds no post. */
	seat?: Filled;
	onStaff: OnStaff;
}) {
	const { t } = useTranslation();
	const post = usePostName();
	return (
		<li className="min-h-0 min-w-0">
			<button
				type="button"
				onClick={(event) => onStaff(person, event.currentTarget)}
				className={`${pressable} flex h-full w-full flex-col gap-3 bg-panel p-4`}
			>
				<span className="flex w-full min-w-0 items-end gap-3">
					<StaffPhoto
						person={person}
						size="h-[clamp(110px,18vh,190px)] w-[clamp(88px,14.4vh,152px)]"
					/>
					<LevelNumber
						value={seat ? seatLevel(seat) : person.level}
						className="ms-auto font-bold font-display text-[clamp(40px,7.4vh,72px)] leading-[0.8]"
					/>
				</span>
				<span className="block w-full min-w-0">
					<PersonName
						person={person}
						className="font-bold font-display text-[clamp(17px,2.7vh,26px)] tracking-heading"
					/>
					<span className="mt-1 flex items-center gap-1.5 text-[14px]">
						{seat ? (
							<>
								<PostIcon seat={seat} />
								{post(seat)}
							</>
						) : (
							<span className="text-muted">{t("staff.unassigned")}</span>
						)}
					</span>
					<span className="mt-1 line-clamp-2 text-[13px] text-muted leading-[1.3]">
						{seat && t(`staff.improves.${seat.role}`)}
					</span>
				</span>
				<Areas person={person} />
			</button>
		</li>
	);
}

function Areas({ person }: { person: Member }) {
	const { t } = useTranslation();
	return (
		<dl className="mt-auto flex w-full flex-col gap-2 text-[13px]">
			{areaValues(person).map(({ area, value }) => (
				<Meter key={area} name={t(`staff.area.${area}`)} value={value} />
			))}
		</dl>
	);
}

function Group({
	title,
	span,
	seats,
	onStaff,
}: {
	title: string;
	span: string;
	seats: Filled[];
	onStaff: OnStaff;
}): ReactNode {
	if (!seats.length) return null;
	return (
		<section
			aria-label={title}
			className={`grid ${span} grid-rows-[auto_1fr] gap-3`}
		>
			<h2 className="col-span-full -mb-1 truncate font-bold text-[15px]">
				{title}
			</h2>
			{seats.map((seat) => (
				<SmallCard key={seat.key} seat={seat} onStaff={onStaff} />
			))}
		</section>
	);
}

function SmallCard({ seat, onStaff }: { seat: Filled; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const post = usePostName();
	return (
		<button
			type="button"
			onClick={(event) => onStaff(seat.person, event.currentTarget)}
			className={`${pressable} flex min-w-0 flex-col gap-2 bg-panel p-3`}
		>
			<span className="flex w-full items-end justify-between">
				<StaffPhoto
					person={seat.person}
					size="h-[clamp(80px,12.5vh,150px)] w-[clamp(64px,10vh,120px)]"
				/>
				<LevelNumber
					value={seatLevel(seat)}
					className="font-bold font-display text-[clamp(26px,4.4vh,46px)] leading-[0.8]"
				/>
			</span>
			<span className="block w-full min-w-0">
				<PersonName
					person={seat.person}
					className="font-semibold text-[clamp(15px,2.2vh,19px)]"
				/>
				<span className="mt-1 flex items-center gap-1.5 text-[13px]">
					<PostIcon seat={seat} />
					<span className="truncate">{post(seat, true)}</span>
				</span>
				<span className="mt-1 line-clamp-2 text-[12px] text-muted leading-[1.25]">
					{t(`staff.improves.${seat.role}`)}
				</span>
			</span>
		</button>
	);
}

/** The card of the Database: portraits side by side. */
export function CompactStaffCards({ seats, onStaff }: StaffViewProps) {
	const post = usePostName();
	return (
		<ul className="m-0 grid list-none grid-cols-4 gap-1 border-line border-t p-0 pt-2">
			{seats.filter(isFilled).map((seat) => (
				<li key={seat.key} className="min-w-0">
					<button
						type="button"
						onClick={(event) => onStaff(seat.person, event.currentTarget)}
						className={`${pressable} flex w-full min-w-0 flex-col gap-1 p-1 text-[12px]`}
					>
						<span className="flex w-full items-end gap-1.5">
							<StaffPhoto person={seat.person} size="h-11 w-9" />
							<span className="flex flex-col items-start gap-1">
								<PostIcon seat={seat} />
								<LevelNumber
									value={seatLevel(seat)}
									className="font-bold text-[15px] leading-none"
								/>
							</span>
						</span>
						<span className="block w-full truncate font-semibold">
							{seat.person.name}
							<span className="sr-only"> {post(seat)}</span>
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}
