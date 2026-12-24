import type {
	CareerFinances,
	ContentDatabase,
	Role,
	StaffRole,
} from "@rift-legends/contracts";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useTeamStaff } from "../database/staff-person";
import { knownRole, staffRows } from "../database/staff-table";

type Contract = CareerFinances["contracts"][number];

/** Whose a contract is and what they do in the club. */
export interface Contracted {
	readonly id: string;
	readonly name: string;
	readonly post: string;
	/** A player's position or a staff member's post, for their icon. */
	readonly icon:
		| { readonly role: Role }
		| { readonly post: StaffRole | undefined; readonly position?: Role };
	readonly contract: Contract;
}

/** Everyone with a contract by the season it ends, the highest wage first. */
export function useContractYears({
	team,
	contracts,
	database,
}: {
	team: string;
	contracts: readonly Contract[];
	database: ContentDatabase;
}) {
	const { t } = useTranslation();
	const members = useMemo(() => staffRows(database), [database]);
	const { people } = useTeamStaff({
		team,
		members,
		positions: database.staff?.positions,
	});
	const player = (id: string, contract: Contract): Contracted => {
		const own = database.players.find((other) => other.id === id);
		return {
			id,
			contract,
			name: own?.handle ?? id,
			post: own ? t(`market.role.${own.role}`) : "",
			icon: own ? { role: own.role } : { post: undefined },
		};
	};
	const staff = (id: string, contract: Contract): Contracted => {
		const seat = people.find(({ person }) => person.id === id);
		const position = seat?.slot?.position;
		// Without a post in the club, the one they are known for.
		const post = seat?.slot
			? position
				? `${t("staff.role.positionalCoach")} (${t(`market.role.${position}`)})`
				: seat.slot.label
			: seat && knownRole(seat.person, t);
		return {
			id,
			contract,
			name: seat?.person.name ?? id,
			post: post ?? "",
			icon: { post: seat?.slot?.role, ...(position && { position }) },
		};
	};
	const all = contracts
		.map((contract) =>
			"player" in contract
				? player(contract.player, contract)
				: staff(contract.staff, contract),
		)
		.sort((a, b) => b.contract.salary - a.contract.salary);
	const seasons = [...new Set(all.map(({ contract }) => contract.untilSeason))];
	return seasons
		.sort((a, b) => a - b)
		.map((season) => ({
			season,
			people: all.filter(({ contract }) => contract.untilSeason === season),
		}));
}
