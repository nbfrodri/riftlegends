import { useTranslation } from "react-i18next";
import { areaAverage } from "../../attribute-areas";
import { CountryFlag } from "../../draft/country-flag";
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

// Proposal B: the head coach large, with the three systems they improve
// (plan 29, §4), and the rest of the staff around them.

type OnStaff = StaffViewProps["onStaff"];

export function StaffHierarchy({ seats, unassigned, onStaff }: StaffViewProps) {
	const { t } = useTranslation();
	const filled = seats.filter(isFilled);
	const head = filled.find(({ role }) => role === "headCoach");
	const positions = filled.filter(({ role }) => role === "positionalCoach");
	const around = filled.filter(
		(seat) => seat !== head && !positions.includes(seat),
	);
	const roomy =
		positions.length === 0 && around.length + unassigned.length <= 3;
	return (
		<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.62fr)_minmax(0,1fr)] gap-[clamp(12px,1.4vw,24px)]">
			{head ? (
				<HeadCoach seat={head} onStaff={onStaff} />
			) : (
				<div className="flex flex-col items-start justify-end gap-1 bg-panel p-5">
					<PostIcon seat={{ role: "headCoach" }} size={20} />
					<p className="font-bold font-display text-[22px] tracking-heading">
						{t("staff.role.headCoach")}
					</p>
					<p className="text-muted">{t("staff.empty")}</p>
				</div>
			)}
			<div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
				<ul className="m-0 flex list-none flex-col gap-2 p-0">
					{around.map((seat) => (
						<Row
							key={seat.key}
							person={seat.person}
							seat={seat}
							roomy={roomy}
							onStaff={onStaff}
						/>
					))}
					{unassigned.map((person) => (
						<Row
							key={person.id}
							person={person}
							roomy={roomy}
							onStaff={onStaff}
						/>
					))}
				</ul>
				{positions.length > 0 && (
					<Positions seats={positions} onStaff={onStaff} />
				)}
				<StaffFooter
					seats={seats.filter(({ role }) => role !== "headCoach")}
					people={filled.map(({ person }) => person)}
				/>
			</div>
		</div>
	);
}

function HeadCoach({ seat, onStaff }: { seat: Filled; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const { person } = seat;
	const { attributes } = person;
	return (
		<button
			type="button"
			onClick={(event) => onStaff(person, event.currentTarget)}
			className={`${pressable} flex max-h-[760px] min-h-0 flex-col justify-between gap-4 bg-panel p-[clamp(16px,1.7vw,28px)]`}
		>
			<span className="flex w-full items-end justify-between gap-4">
				<StaffPhoto
					person={person}
					size="h-[clamp(170px,31vh,320px)] w-[clamp(136px,24.8vh,256px)]"
				/>
				<LevelNumber
					value={seatLevel(seat)}
					className="font-bold font-display text-[clamp(56px,10.5vh,108px)] leading-[0.8]"
				/>
			</span>
			<span className="block w-full min-w-0">
				<PersonName
					person={person}
					className="font-bold font-display text-[clamp(24px,4.4vh,44px)] leading-tight tracking-heading"
				/>
				<span className="mt-1 flex items-center gap-2 text-[15px]">
					<PostIcon seat={{ role: "headCoach" }} />
					{t("staff.role.headCoach")}
				</span>
			</span>
			<dl className="flex w-full flex-col gap-2.5 text-[14px]">
				<Meter
					name={t("staff.area.draft")}
					value={areaValues(person)[0]?.value ?? 0}
				/>
				<Meter
					name={t("staff.system.betweenGames")}
					value={attributes.betweenGames}
				/>
				<Meter
					name={t("staff.system.gamePlan")}
					value={areaAverage(attributes, [
						"gamePlan",
						"tacticalPauses",
						"lateGame",
						"macro",
					])}
				/>
			</dl>
		</button>
	);
}

function Row({
	person,
	seat,
	roomy,
	onStaff,
}: {
	person: Member;
	/** Without one, the person holds no post. */
	seat?: Filled;
	/** With few people, each one also shows their areas. */
	roomy: boolean;
	onStaff: OnStaff;
}) {
	const { t } = useTranslation();
	const post = usePostName();
	return (
		<li>
			<button
				type="button"
				onClick={(event) => onStaff(person, event.currentTarget)}
				className={`${pressable} grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 bg-panel px-3 ${roomy ? "py-3" : "py-1.5"}`}
			>
				<StaffPhoto
					person={person}
					size={
						roomy
							? "row-span-2 h-[clamp(96px,15vh,150px)] w-[clamp(77px,12vh,120px)]"
							: "h-[clamp(40px,6vh,76px)] w-[clamp(32px,4.8vh,61px)]"
					}
				/>
				<span className="flex min-w-0 items-center gap-3">
					<span className="min-w-0 flex-1">
						<PersonName person={person} className="font-semibold text-[16px]" />
						<span className="mt-0.5 flex items-center gap-1.5 text-[13px]">
							{seat && <PostIcon seat={seat} />}
							{seat ? post(seat) : t("staff.unassigned")}
						</span>
					</span>
					{seat && (
						<span className="max-w-[45%] text-right text-[13px] text-muted">
							{t(`staff.improves.${seat.role}`)}
						</span>
					)}
					<LevelNumber
						value={seat ? seatLevel(seat) : person.level}
						className="w-[2.2em] shrink-0 text-right font-bold font-display text-[clamp(22px,3.6vh,34px)] leading-none"
					/>
				</span>
				{roomy && (
					<dl className="grid grid-cols-5 gap-3 text-[13px]">
						{areaValues(person).map(({ area, value }) => (
							<Meter key={area} name={t(`staff.area.${area}`)} value={value} />
						))}
					</dl>
				)}
			</button>
		</li>
	);
}

/** The position coaches in one line, like the lineup they train. */
function Positions({ seats, onStaff }: { seats: Filled[]; onStaff: OnStaff }) {
	const { t } = useTranslation();
	const post = usePostName();
	return (
		<section aria-label={t("staff.group.positions")}>
			<h2 className="mb-1.5 font-bold text-[15px]">
				{t("staff.group.positions")}
				<span className="ms-3 font-normal text-[13px] text-muted">
					{t("staff.improves.positionalCoach")}
				</span>
			</h2>
			<ul className="m-0 grid list-none grid-cols-5 gap-2 p-0">
				{seats.map((seat) => (
					<li key={seat.key} className="min-w-0">
						<button
							type="button"
							onClick={(event) => onStaff(seat.person, event.currentTarget)}
							className={`${pressable} flex w-full min-w-0 flex-col gap-1 bg-panel p-2`}
						>
							<span className="flex w-full items-center gap-1.5 text-[13px]">
								<PostIcon seat={seat} />
								{post(seat, true)}
								<span className="ms-auto inline-flex">
									<CountryFlag country={seat.person.nationality} />
								</span>
							</span>
							<span className="flex w-full items-end justify-between">
								<StaffPhoto
									person={seat.person}
									size="h-[clamp(40px,6vh,80px)] w-[clamp(32px,4.8vh,64px)]"
								/>
								<LevelNumber
									value={seatLevel(seat)}
									className="font-bold font-display text-[clamp(18px,2.9vh,28px)] leading-[0.8]"
								/>
							</span>
							<PersonName
								flag={false}
								person={seat.person}
								className="w-full font-semibold text-[14px]"
							/>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

/** The card of the Database: the head coach first, the rest in small. */
export function CompactStaffHierarchy({ seats, onStaff }: StaffViewProps) {
	const { t } = useTranslation();
	const post = usePostName();
	const filled = seats.filter(isFilled);
	const head = filled.find(({ role }) => role === "headCoach");
	const rest = filled.filter((seat) => seat !== head);
	return (
		<div className="flex flex-col gap-1 border-line border-t pt-2 text-[13px]">
			{head && (
				<button
					type="button"
					onClick={(event) => onStaff(head.person, event.currentTarget)}
					className={`${pressable} flex w-full items-center gap-2.5 p-1`}
				>
					<StaffPhoto person={head.person} size="h-12 w-[38px]" />
					<span className="min-w-0 flex-1">
						<PersonName
							person={head.person}
							className="font-semibold text-[15px]"
						/>
						<span className="flex items-center gap-1.5 text-muted">
							<PostIcon seat={{ role: "headCoach" }} />
							{t("staff.role.headCoach")}
						</span>
					</span>
					<LevelNumber
						value={seatLevel(head)}
						className="font-bold font-display text-[22px] leading-none"
					/>
				</button>
			)}
			<ul className="m-0 grid list-none grid-cols-2 gap-x-2 p-0">
				{rest.map((seat) => (
					<li key={seat.key} className="min-w-0">
						<button
							type="button"
							onClick={(event) => onStaff(seat.person, event.currentTarget)}
							className={`${pressable} flex w-full min-w-0 items-center gap-1.5 p-1`}
						>
							<PostIcon seat={seat} />
							<span className="min-w-0 flex-1 truncate font-semibold">
								{seat.person.name}
								<span className="sr-only"> {post(seat)}</span>
							</span>
							<LevelNumber value={seatLevel(seat)} className="font-semibold" />
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}
