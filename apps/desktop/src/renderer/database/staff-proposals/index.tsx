import { useTranslation } from "react-i18next";
import type { Member, Staff } from "../staff-table";
import { CompactStaffCards, StaffCards } from "./cards";
import { CompactStaffHierarchy, StaffHierarchy } from "./hierarchy";
import { type Proposal, teamSeats } from "./shared";
import { CompactStaffRoster, StaffRoster } from "./table";

export { staffProposal } from "./shared";

const VIEWS = {
	a: { page: StaffCards, compact: CompactStaffCards },
	b: { page: StaffHierarchy, compact: CompactStaffHierarchy },
	c: { page: StaffRoster, compact: CompactStaffRoster },
};

export function StaffProposal({
	proposal,
	compact = false,
	team,
	members,
	positions,
	onStaff,
}: {
	proposal: Proposal;
	compact?: boolean;
	team: string;
	members: readonly Member[];
	positions: Staff["positions"] | undefined;
	onStaff: (person: Member, trigger: HTMLElement) => void;
}) {
	const { t } = useTranslation();
	const { seats, unassigned } = teamSeats(team, members, positions);
	if (!unassigned.length && seats.every((seat) => !seat.person))
		return compact ? null : (
			<p className="bg-panel p-4 text-muted">{t("staff.none")}</p>
		);
	const View = VIEWS[proposal][compact ? "compact" : "page"];
	return <View seats={seats} unassigned={unassigned} onStaff={onStaff} />;
}
