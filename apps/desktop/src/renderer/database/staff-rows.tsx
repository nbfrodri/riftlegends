import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import {
	Level,
	levelIn,
	Photo,
	PostIcon,
	type StaffProps,
	useTeamStaff,
} from "./staff-person";

/** The staff on a team's card of the Database: rows like the players'. */
export function StaffRows({ onStaff, ...staff }: StaffProps) {
	const { t } = useTranslation();
	const { people } = useTeamStaff(staff);
	if (!people.length) return null;
	return (
		<ul className="relative m-0 flex list-none flex-col gap-0.5 border-line border-t p-0 pt-2">
			{people.map((seat) => (
				<li key={seat.person.id}>
					{/* On the row, so keyboard focus opens it too. */}
					<Tooltip content={seat.person.name}>
						<button
							type="button"
							onClick={(event) => onStaff(seat.person, event.currentTarget)}
							className="press flex w-full cursor-pointer items-center gap-2 rounded-control px-1 py-0.5 text-left text-table hover:bg-surface focus-visible:outline-2 focus-visible:outline-action"
						>
							<Photo person={seat.person} size="h-7 w-6" />
							<PostIcon post={seat.slot?.role} position={seat.slot?.position} />
							<span className="min-w-0 flex-1 truncate font-semibold">
								{seat.person.name}
							</span>{" "}
							<span className="text-[12px] text-muted">
								{t(
									seat.slot
										? `staff.role.${seat.slot.role}`
										: "staff.unassigned",
								)}
								{seat.slot?.position && (
									<span className="sr-only">
										{" "}
										{t(`market.role.${seat.slot.position}`)}
									</span>
								)}
							</span>
							<Level
								value={levelIn(seat)}
								className="w-6 text-right font-semibold"
							/>
						</button>
					</Tooltip>
				</li>
			))}
		</ul>
	);
}
