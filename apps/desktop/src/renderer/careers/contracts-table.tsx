import {
	type CareerFinances,
	type ContentDatabase,
	ROLES,
} from "@rift-legends/contracts";
import {
	CellText,
	DataTable,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { type ReactNode, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { GameRoleIcon } from "../assets/game-role-icon";
import { Photo, PostIcon, useTeamStaff } from "../database/staff-person";
import { KnownRole, staffRows } from "../database/staff-table";
import { EstimatedText } from "../estimated-mark";
import { useMoney } from "../money";
import { Panel } from "./panel";

type Contract = CareerFinances["contracts"][number];
interface Row {
	readonly id: string;
	readonly name: string;
	/** Sorts the posts: the positions first, then the staff's in order. */
	readonly order: number;
	readonly post: ReactNode;
	readonly icon: ReactNode;
	readonly contract: Contract;
}

/** A position coach's position is its icon, and read out. */
function Post({
	seat: { person, slot },
}: {
	seat: ReturnType<typeof useTeamStaff>["people"][number];
}) {
	const { t } = useTranslation();
	if (!slot) return <KnownRole member={person} />;
	if (!slot.position) return slot.label;
	return (
		<>
			{t("staff.role.positionalCoach")}
			<span className="sr-only"> ({t(`market.role.${slot.position}`)})</span>
		</>
	);
}

/** Who each contract is of, with the highest wage first. */
function useRows(
	team: string,
	contracts: readonly Contract[],
	database: ContentDatabase,
) {
	const { t } = useTranslation();
	const members = useMemo(() => staffRows(database), [database]);
	const { people } = useTeamStaff({
		team,
		members,
		positions: database.staff?.positions,
	});
	return contracts
		.map((contract): Row => {
			if ("player" in contract) {
				const id = contract.player;
				const player = database.players.find((other) => other.id === id);
				return {
					id,
					contract,
					name: player?.handle ?? id,
					order: player ? ROLES.indexOf(player.role) : ROLES.length,
					post: player && t(`market.role.${player.role}`),
					icon: player && <GameRoleIcon role={player.role} size={16} />,
				};
			}
			const id = contract.staff;
			const index = people.findIndex(({ person }) => person.id === id);
			const seat = people[index];
			return {
				id,
				contract,
				name: seat?.person.name ?? id,
				order: ROLES.length + 1 + index,
				post: seat && <Post seat={seat} />,
				icon: (
					<PostIcon post={seat?.slot?.role} position={seat?.slot?.position} />
				),
			};
		})
		.sort((a, b) => b.contract.salary - a.contract.salary);
}

/** Each player and staff member with their wage and their last season. */
export function ContractsTable({
	team,
	contracts,
	database,
}: {
	team: string;
	contracts: readonly Contract[];
	database: ContentDatabase;
}) {
	const { t, i18n } = useTranslation();
	const { money } = useMoney();
	const rows = useRows(team, contracts, database);
	const title = t("career.finances.contracts");
	const told = (
		{ estimated }: Contract,
		term: Contract["estimated"][number],
		text: ReactNode,
	) =>
		estimated.includes(term) ? (
			<EstimatedText hanging>{text}</EstimatedText>
		) : (
			text
		);
	const columns: DataTableColumn<Row>[] = [
		{
			id: "name",
			header: t("career.finances.column.name"),
			value: ({ name }) => name,
			cell: ({ id, name }) => (
				<span className="inline-flex max-w-full items-center gap-2 align-middle">
					<Photo
						person={{ id, name }}
						size="h-[clamp(24px,4.2vh,38px)] w-[clamp(19px,3.4vh,30px)]"
					/>
					<CellText>
						<span className="font-semibold">{name}</span>
					</CellText>
				</span>
			),
		},
		{
			id: "post",
			header: t("career.finances.column.post"),
			value: ({ order }) => order,
			cell: ({ post, icon }) => (
				<span className="inline-flex max-w-full items-center gap-1.5 align-middle">
					{icon}
					<CellText>{post}</CellText>
				</span>
			),
			width: "clamp(10rem,12.5vw,16rem)",
		},
		{
			id: "salary",
			header: t("career.finances.column.salary"),
			value: ({ contract }) => contract.salary,
			cell: ({ contract }) => (
				<span className="inline-block min-w-[6.5em] text-right">
					{told(contract, "salary", money(contract.salary))}
				</span>
			),
			numeric: true,
			descFirst: true,
			width: "clamp(7rem,8.75vw,11rem)",
		},
		{
			id: "until",
			header: t("career.finances.column.until"),
			value: ({ contract }) => contract.untilSeason,
			cell: ({ contract }) =>
				told(contract, "untilSeason", contract.untilSeason),
			numeric: true,
			width: "clamp(7.25rem,9.1vw,11rem)",
		},
	];
	return (
		<Panel title={title}>
			<DataTable
				className="min-h-0 flex-1"
				rowHeight="h-[clamp(30px,5vh,46px)]"
				label={title}
				data={rows}
				columns={columns}
				getRowId={({ id }) => id}
				filterable={false}
				emptyText={t("career.finances.noContracts")}
				locale={i18n.language}
			/>
		</Panel>
	);
}
