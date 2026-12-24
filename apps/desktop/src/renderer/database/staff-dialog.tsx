import {
	type ContentDatabase,
	STAFF_AREAS,
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffAttribute,
	type StaffRole,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AreaRadar } from "../attribute-radar";
import { AttributeGrid } from "../draft/board/player-card";
import { EstimatedText } from "../estimated-mark";
import { levelColor, levelOf } from "../level-scale";
import { StaffValue } from "../market/value-in-card";
import { compareItem, PersonDialog } from "./person-dialog";
import {
	KnownRole,
	type Member,
	type Staff,
	staffRows,
	staffSlots,
} from "./staff-table";

type Area = keyof typeof STAFF_AREAS;
const areas = Object.entries(STAFF_AREAS) as [
	Area,
	readonly StaffAttribute[],
][];
/** Which attributes count in a post, and how much. */
export function usePostHelp(weights: Staff["weights"]) {
	const { t, i18n } = useTranslation();
	return (role: StaffRole) =>
		[2, 1]
			.map((weight) =>
				t("staff.weight", {
					weight,
					list: new Intl.ListFormat(i18n.language).format(
						STAFF_ATTRIBUTES.filter((key) => weights[role][key] === weight).map(
							(key) => t(`staff.attr.${key}`),
						),
					),
				}),
			)
			.join(". ");
}
function PostLevels({
	member,
	weights,
}: {
	member: Member;
	weights: Staff["weights"];
}) {
	const { t } = useTranslation();
	const help = usePostHelp(weights);
	return (
		<section className="pb-[2vh]">
			<h3 className="mb-2 font-bold text-[clamp(14px,2.2vh,19px)]">
				{t("staff.posts")}
			</h3>
			<div className="grid grid-cols-5 gap-2 border-line border-t pt-2">
				{STAFF_ROLES.map((role) => {
					const value = member.levels[role];
					return (
						<Tooltip key={role} focusable content={help(role)}>
							<p className="whitespace-nowrap text-[clamp(13px,1.9vh,17px)] text-muted focus-visible:outline-offset-1">
								<span>{t(`staff.role.${role}`)}</span>
								<strong
									className={`block font-display text-[clamp(26px,4.7vh,46px)] leading-tight tabular-nums ${levelColor[levelOf(value)]}`}
								>
									{value}
								</strong>
							</p>
						</Tooltip>
					);
				})}
			</div>
		</section>
	);
}
export function useStaffCard(data?: ContentDatabase) {
	const members = useMemo(() => staffRows(data), [data]);
	const [open, setOpen] = useState<{
		member: Member;
		trigger: HTMLElement | null;
	} | null>(null);
	return {
		members,
		openStaff: (member: Member, trigger: HTMLElement | null) =>
			setOpen({ member, trigger }),
		staffCard: open && data?.staff && (
			<StaffDialog
				{...open}
				members={members}
				staff={data.staff}
				onClose={() => setOpen(null)}
			/>
		),
	};
}

export function StaffDialog({
	member,
	members,
	staff,
	trigger,
	onClose,
}: {
	member: Member;
	members: Member[];
	staff: Staff;
	trigger: HTMLElement | null;
	onClose: () => void;
}) {
	const { t, i18n } = useTranslation();
	const [compare, setCompare] = useState("");
	const current = staffSlots(
		member.team === null ? undefined : staff.positions[member.team],
		t,
	).find(({ id }) => id === member.id)?.label;
	const mean = staff.averages[member.knownRole.role];
	const label = t("roleAverage.group");
	const average =
		compare === "average:role" && mean
			? { name: label, attributes: mean }
			: undefined;
	const other = average
		? { handle: label, attributes: average.attributes }
		: members.find((p) => p.id === compare);
	const groups = [
		{
			items: [
				{ value: "", label: t("playerRadar.none") },
				...(mean ? [{ value: "average:role", label }] : []),
			],
		},
		...STAFF_ROLES.map((role) => ({
			label: t(`staff.role.${role}`),
			items: members
				.filter((p) => p.id !== member.id && p.knownRole.role === role)
				.map(compareItem),
		})).filter((group) => group.items.length),
	];
	const heading = (area: Area) => t(`staff.area.${area}`);
	const name = (key: StaffAttribute) => t(`staff.attr.${key}`);
	const estimated = member.estimated ?? [];
	const all = STAFF_ATTRIBUTES.every((key) => estimated.includes(key));
	const languages = new Intl.DisplayNames(i18n.language, { type: "language" });
	const spoken = member.languages
		.map((code) => languages.of(code) ?? code)
		.join(", ");
	return (
		<PersonDialog
			player={member}
			name={<span className="truncate">{member.name}</span>}
			label={t("staff.label", { handle: member.name })}
			closeLabel={t("staff.close")}
			searchLabel={t("staff.search")}
			trigger={trigger}
			onClose={onClose}
			worth={<StaffValue id={member.id} />}
			role={
				<span>
					<KnownRole member={member} />
				</span>
			}
			details={
				<span>
					{estimated.includes("languages") ? (
						<EstimatedText>{spoken}</EstimatedText>
					) : (
						spoken
					)}
				</span>
			}
			controls={
				<div className="flex items-center gap-6 self-center text-[clamp(13px,2vh,17px)] text-muted">
					<span>
						{t("staff.current", { post: current ?? t("staff.unassigned") })}
					</span>
					{all && <span>{t("staff.estimated")}</span>}
				</div>
			}
			options={{ groups }}
			compareId={compare}
			setCompareId={setCompare}
			radar={
				<AreaRadar
					people={other ? [member, other] : [member]}
					areas={areas}
					name={name}
					heading={heading}
				/>
			}
		>
			<AttributeGrid
				compactHeadings
				average={average}
				attributes={member.attributes}
				areas={areas}
				size="dialog"
				estimated={all ? [] : estimated}
				heading={heading}
				name={name}
				help={(key) => t(`staff.help.${key}`)}
			/>
			<PostLevels member={member} weights={staff.weights} />
		</PersonDialog>
	);
}
