import {
	type ContentDatabase,
	ROLES,
	STAFF_ROLES,
	type StaffMember,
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
function knownRole(
	{ knownRole: post }: Pick<StaffMember, "knownRole">,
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
					items={STAFF_ROLES.map((value) => ({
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
export function staffSlots(
	posts: Staff["positions"][string] | undefined,
	t: Translate,
) {
	return [
		["headCoach", t("staff.role.headCoach"), posts?.headCoach],
		["assistantCoach", t("staff.role.assistantCoach"), posts?.assistantCoach],
		...[0, 1, 2].map(
			(index) =>
				[
					"analyst",
					`${t("staff.role.analyst")} ${index + 1}`,
					posts?.analysts[index],
				] as const,
		),
		...ROLES.map(
			(role) =>
				[
					"positionalCoach",
					`${t("staff.role.positionalCoach")} (${t(`market.role.${role}`)})`,
					posts?.positionalCoaches[role],
				] as const,
		),
		["psychologist", t("staff.role.psychologist"), posts?.psychologist],
	] as const;
}
