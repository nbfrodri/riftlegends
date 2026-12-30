import { STAFF_ROLES, type StaffRole } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { MoneyLines } from "../careers/money-lines";
import { Level, Photo, PostIcon } from "../database/staff-person";
import type { Holder } from "./staff-rows";

// The post the staff of the Market is looked at for (plan 29, U1), with who has
// each one in the user's club: what is missing is seen before looking.

export function PostChoice({
	value,
	holders,
	onChange,
}: {
	value: StaffRole;
	/** Every post of the user's club; none without a club. */
	holders: readonly Holder[];
	onChange: (post: StaffRole) => void;
}) {
	const { t } = useTranslation();
	return (
		<SegmentedControl
			label={t("market.staff.post")}
			value={value}
			onChange={onChange}
			className="flex shrink-0 text-[clamp(13px,1.02vw,14px)] [&>label]:flex-auto [&>label>span]:h-full [&>label>span]:px-1.5"
			options={STAFF_ROLES.map((role) => {
				const own = holders.filter(({ slot }) => slot.role === role);
				return {
					value: role,
					icon: <PostIcon post={role} />,
					label: <PostLabel role={role} holders={own} />,
					...(own.length > 0 && {
						description: own
							.map(({ slot, person }) =>
								person
									? `${person.name} ${person.levels[slot.role]}`
									: t("staff.vacant"),
							)
							.join(", "),
					}),
				};
			})}
		/>
	);
}

function PostLabel({
	role,
	holders,
}: {
	role: StaffRole;
	holders: readonly Holder[];
}) {
	const { t } = useTranslation();
	const [only] = holders;
	const name = t(`staff.role.${role}`);
	if (!only) return <span className="whitespace-nowrap">{name}</span>;
	return (
		<Tooltip
			heading={name}
			extra={
				<MoneyLines
					lines={holders.map(({ slot, person }, place) => ({
						key: `${slot.position ?? place}`,
						label: person?.name ?? t("staff.vacant"),
						amount: person ? String(person.levels[role]) : "",
					}))}
				/>
			}
		>
			<span className="grid min-w-0 flex-1 gap-1 text-left">
				<span className="whitespace-nowrap font-semibold">{name}</span>
				<span aria-hidden="true" className="flex h-6 items-center gap-1">
					{holders.map((holder, place) => (
						<Face key={holder.slot.position ?? place} person={holder.person} />
					))}
					{holders.length === 1 && only.person && (
						<Level
							value={only.person.levels[role]}
							className="ms-1 font-bold font-display text-[18px]"
						/>
					)}
				</span>
			</span>
		</Tooltip>
	);
}

const Face = ({ person }: Pick<Holder, "person">) =>
	person ? (
		<Photo person={person} size="h-6 w-5" />
	) : (
		<span className="block h-6 w-5 border border-muted border-dashed" />
	);
