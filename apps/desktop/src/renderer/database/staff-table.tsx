import {
	type ContentDatabase,
	KNOWN_STAFF_ROLES,
	ROLES,
	type Role,
	type StaffId,
	type StaffMember,
	type StaffPost,
	type StaffRole,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import {
	CellText,
	type DataTableColumn,
} from "@rift-legends/ui-kit/components/data-table";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { EstimatedText } from "../estimated-mark";
import { FilterPanel } from "../filter-panel";
import { Choice, LeagueChoice } from "./database-filter-panel";
import { PersonTable } from "./database-tables";
import { usePersonColumns } from "./player-columns";

export type Staff = NonNullable<ContentDatabase["staff"]>;
export function staffRows(data?: ContentDatabase) {
	const teams = new Map(data?.teams.map((team) => [team.id, team]));
	return (data?.staff?.members ?? []).map((member) => {
		const team = member.team === null ? undefined : teams.get(member.team);
		return {
			...member,
			handle: member.name,
			teamName: team?.name ?? member.team ?? "",
			...(team?.league && { league: team.league }),
			level: member.levels[member.knownRole.role],
		};
	});
}
export type Member = ReturnType<typeof staffRows>[number];
export function knownRole(
	{ knownRole: post }: { knownRole: StaffMember["knownRole"] | StaffPost },
	t: Translate,
) {
	const label = t(`staff.role.${post.role}`);
	return post.role === "positionalCoach"
		? `${label} (${t(`market.role.${post.position}`)})`
		: label;
}
/** The role read from the source; an estimated one says so (plan 29, D2). */
export function KnownRole({
	member,
}: {
	member: Pick<StaffMember, "knownRole" | "estimated">;
}) {
	const { t } = useTranslation();
	const role = knownRole(member, t);
	return member.estimated?.includes("role") ? (
		<EstimatedText>{role}</EstimatedText>
	) : (
		role
	);
}
export function StaffTable({
	members,
	onOpen,
}: {
	members: Member[];
	onOpen: (person: Member, trigger: HTMLElement | null) => void;
}) {
	const { t } = useTranslation();
	const [role, setRole] = useState<string | null>(null);
	const [league, setLeague] = useState<string | null>(null);
	const roleColumn = useMemo<DataTableColumn<Member>>(
		() => ({
			id: "role",
			header: t("staff.known"),
			value: (p) => knownRole(p, t),
			cell: (p) => (
				<CellText>
					<KnownRole member={p} />
				</CellText>
			),
			width: "11rem",
		}),
		[t],
	);
	const { columns } = usePersonColumns(t("staff.name"), roleColumn);
	const rows = members.filter(
		(m) =>
			(!role || m.knownRole.role === role) && (!league || m.league === league),
	);
	return (
		<div className="flex min-h-0 flex-1 gap-[clamp(10px,1vw,16px)]">
			<FilterPanel
				clearDisabled={!role && !league}
				onClear={() => {
					setRole(null);
					setLeague(null);
				}}
			>
				<Choice
					label={t("staff.known")}
					searchLabel={t("staff.roleSearch")}
					anyLabel={t("staff.all")}
					items={KNOWN_STAFF_ROLES.map((value) => ({
						value,
						label: t(`staff.role.${value}`),
					}))}
					value={role}
					onChange={setRole}
				/>
				<LeagueChoice
					leagues={[...new Set(members.flatMap((m) => m.league ?? []))]}
					value={league}
					onChange={setLeague}
				/>
			</FilterPanel>
			<section
				aria-label={t("database.tab.staff")}
				className="flex min-w-0 flex-1 flex-col gap-2"
			>
				<PersonTable
					rows={rows}
					columns={columns}
					total={members.length}
					onOpen={onOpen}
					staff
				/>
			</section>
		</div>
	);
}
/** Every post of a team in order, with the id of who holds it, if anyone. */
export function staffSlots(
	posts: Staff["positions"][string] | undefined,
	t: Translate,
): {
	role: StaffRole;
	/** Only a position coach's. */
	position?: Role;
	label: string;
	id: StaffId | undefined;
}[] {
	const role = (key: StaffRole) => t(`staff.role.${key}`);
	return [
		{ role: "headCoach", label: role("headCoach"), id: posts?.headCoach },
		{
			role: "assistantCoach",
			label: role("assistantCoach"),
			id: posts?.assistantCoach,
		},
		...[0, 1, 2].map((index) => ({
			role: "analyst" as const,
			label: `${role("analyst")} ${index + 1}`,
			id: posts?.analysts[index],
		})),
		...ROLES.map((position) => ({
			role: "positionalCoach" as const,
			position,
			label: `${role("positionalCoach")} (${t(`market.role.${position}`)})`,
			id: posts?.positionalCoaches[position],
		})),
		{
			role: "psychologist",
			label: role("psychologist"),
			id: posts?.psychologist,
		},
		{
			role: "sportingDirector",
			label: role("sportingDirector"),
			id: posts?.sportingDirector,
		},
	];
}
