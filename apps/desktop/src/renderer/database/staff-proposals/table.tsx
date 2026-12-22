import {
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Member } from "../staff-table";
import {
	areaValues,
	type Filled,
	isFilled,
	LevelNumber,
	PersonName,
	PostIcon,
	pressable,
	StaffFooter,
	StaffPhoto,
	type StaffViewProps,
	seatLevel,
	usePostName,
} from "./shared";

// Proposal C: a table like the roster's, with the average of each area.

type Row = { person: Member; seat: Filled | undefined; order: number };

export function StaffRoster({ seats, unassigned, onStaff }: StaffViewProps) {
	const { t, i18n } = useTranslation();
	const post = usePostName();
	const rows: Row[] = [
		...seats
			.filter(isFilled)
			.map((seat, order) => ({ person: seat.person, seat, order })),
		...unassigned.map((person, i) => ({
			person,
			seat: undefined,
			order: seats.length + i,
		})),
	];
	const roomy = rows.length <= 4;
	const columns = useMemo<DataTableColumn<Row>[]>(
		() => [
			{
				id: "person",
				header: t("staff.name"),
				value: ({ person }) => person.name,
				cell: ({ person }) => (
					<span className="flex items-center gap-2.5">
						<StaffPhoto
							person={person}
							size={
								roomy
									? "h-[clamp(50px,8.2vh,80px)] w-[clamp(40px,6.6vh,64px)]"
									: "h-[clamp(32px,4.7vh,50px)] w-[clamp(26px,3.8vh,40px)]"
							}
						/>
						<PersonName person={person} className="font-semibold" />
					</span>
				),
			},
			{
				id: "post",
				header: t("staff.post"),
				value: ({ order }) => order,
				cell: ({ seat }) =>
					seat ? (
						<span className="flex items-center gap-2.5">
							<PostIcon seat={seat} size={20} />
							<span className="min-w-0 leading-tight">
								<span className="block truncate">{post(seat)}</span>
								<span className="block truncate text-[12px] text-muted">
									{t(`staff.improves.${seat.role}`)}
								</span>
							</span>
						</span>
					) : (
						<span className="text-muted">{t("staff.unassigned")}</span>
					),
				width: "18rem",
			},
			{
				id: "level",
				header: t("competition.team.column.rating"),
				value: ({ seat, person }) => (seat ? seatLevel(seat) : person.level),
				cell: ({ seat, person }) => (
					<LevelNumber
						value={seat ? seatLevel(seat) : person.level}
						className="font-bold text-[1.15em]"
					/>
				),
				numeric: true,
				descFirst: true,
				width: "4.5rem",
			},
			...(
				["draft", "tactics", "management", "development", "mentality"] as const
			).map(
				(area): DataTableColumn<Row> => ({
					id: area,
					header: t(`staff.area.${area}`),
					value: ({ person }) => areaOf(person, area),
					cell: ({ person }) => <LevelNumber value={areaOf(person, area)} />,
					numeric: true,
					descFirst: true,
					width: area === "draft" ? "4rem" : "6.1rem",
				}),
			),
		],
		[t, post, roomy],
	);
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<DataTable
				className="min-h-0"
				rowHeight={
					roomy ? "h-[clamp(60px,9.5vh,92px)]" : "h-[clamp(38px,5.4vh,58px)]"
				}
				label={t("database.tab.staff")}
				data={rows}
				columns={columns}
				getRowId={({ person }) => person.id}
				filterable={false}
				emptyText={t("staff.none")}
				locale={i18n.language}
				onRowActivate={({ person }) =>
					onStaff(person, document.activeElement as HTMLElement)
				}
				rowActionLabel={() => t("staff.open")}
			/>
			<StaffFooter seats={seats} people={rows.map(({ person }) => person)} />
		</div>
	);
}

type Area = ReturnType<typeof areaValues>[number]["area"];
const areaOf = (person: Member, area: Area) =>
	areaValues(person).find((entry) => entry.area === area)?.value ?? 0;

/** The card of the Database: rows like the players above them. */
export function CompactStaffRoster({ seats, onStaff }: StaffViewProps) {
	const { t } = useTranslation();
	return (
		<ul className="m-0 flex list-none flex-col gap-0.5 border-line border-t p-0 pt-2">
			{seats.filter(isFilled).map((seat) => (
				<li key={seat.key}>
					<button
						type="button"
						onClick={(event) => onStaff(seat.person, event.currentTarget)}
						className={`${pressable} flex w-full items-center gap-2 px-1 py-0.5 text-table`}
					>
						<StaffPhoto person={seat.person} size="h-7 w-6" />
						<PostIcon seat={seat} />
						<span className="min-w-0 flex-1 truncate font-semibold">
							{seat.person.name}
						</span>
						<span className="text-[12px] text-muted">
							{t(`staff.role.${seat.role}`)}
						</span>
						<LevelNumber
							value={seatLevel(seat)}
							className="w-6 text-right font-semibold"
						/>
					</button>
				</li>
			))}
		</ul>
	);
}
