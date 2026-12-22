import type { StaffId } from "@rift-legends/contracts";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
} from "@rift-legends/ui-kit/components/select";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { CircleDashed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Level, type Seat, type Slot } from "../database/staff-person";
import { KnownRole } from "../database/staff-table";
import { CountryFlag } from "../draft/country-flag";

/** The option that leaves the post without anyone. */
const NOBODY = "";

/** Who holds `slot`: the club's staff by their level in it, then nobody. */
export function PostSelect({
	slot,
	people,
	disabled,
	readOnly,
	className,
	onChange,
}: {
	slot: Slot;
	people: readonly Seat[];
	disabled: boolean;
	/** For now its list opens but takes no choice; it keeps the focus. */
	readOnly: boolean;
	className: string;
	onChange: (person: StaffId | null) => void;
}) {
	const { t } = useTranslation();
	const holder = people.find(({ person }) => person.id === slot.id)?.person;
	const candidates = people
		// The places of the analysts are equal: moving between them does nothing.
		.filter(
			(seat) =>
				seat.person === holder ||
				slot.role !== "analyst" ||
				seat.slot?.role !== "analyst",
		)
		.sort((a, b) => b.person.levels[slot.role] - a.person.levels[slot.role]);
	return (
		<Select
			value={holder?.id ?? NOBODY}
			disabled={disabled}
			readOnly={readOnly}
			onValueChange={(value, { reason }) => {
				// Only a choice in the list is saved: the select also resets itself
				// when the holder leaves an open list, and typing over it closed
				// would change the post unseen.
				if (reason !== "item-press") return;
				onChange(
					people.find(({ person }) => person.id === value)?.person.id ?? null,
				);
			}}
		>
			{/* On the trigger, so keyboard focus opens it too. */}
			<Tooltip content={holder?.name} disabled={!holder}>
				<SelectTrigger aria-label={slot.label} className={className}>
					<span className={cn("truncate", !holder && "font-normal text-muted")}>
						{holder?.name ?? t("staff.vacant")}
					</span>
				</SelectTrigger>
			</Tooltip>
			<SelectContent>
				{candidates.map(({ person, slot: current }) => (
					<SelectItem
						key={person.id}
						value={person.id}
						label={person.name}
						icon={
							<CountryFlag
								country={person.nationality}
								className="h-[11px] w-4"
								decorative
							/>
						}
					>
						<span className="flex w-[max(clamp(270px,22vw,380px),calc(var(--anchor-width)-78px))] items-center justify-between gap-4">
							<span className="min-w-0">
								<span className="block truncate font-semibold text-[15px]">
									{person.name}
								</span>{" "}
								<span className="block truncate font-normal text-[13px] text-muted">
									{current
										? t("staff.now", { post: current.label })
										: t("staff.unassigned")}
									{current?.role !== person.knownRole.role && (
										<>
											{`. ${t("staff.known")}: `}
											<KnownRole member={person} />
										</>
									)}
								</span>
							</span>{" "}
							<Level
								value={person.levels[slot.role]}
								className="font-bold font-display text-[20px]"
							/>
						</span>
					</SelectItem>
				))}
				<SelectItem
					value={NOBODY}
					label={t("staff.vacant")}
					icon={<CircleDashed size={16} />}
				>
					{t("staff.vacant")}
				</SelectItem>
			</SelectContent>
		</Select>
	);
}
