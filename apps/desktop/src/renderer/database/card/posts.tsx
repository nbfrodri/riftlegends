import {
	STAFF_ATTRIBUTES,
	STAFF_ROLES,
	type StaffRole,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useTranslation } from "react-i18next";
import { levelFill, levelOf } from "../../level-scale";
import { PostIcon } from "../staff-person";
import type { Member, Staff } from "../staff-table";
import { LevelFigure } from "./portrait";

/** Which attributes count in a post, and how much. */
export function usePostHelp(weights: Staff["weights"]) {
	const { t, i18n } = useTranslation();
	return (role: StaffRole) =>
		[2, 1]
			.map((weight) => ({
				weight,
				attributes: STAFF_ATTRIBUTES.filter(
					(key) => weights[role][key] === weight,
				),
			}))
			.filter(({ attributes }) => attributes.length > 0)
			.map(({ weight, attributes }) =>
				t("staff.weight", {
					weight,
					list: new Intl.ListFormat(i18n.language).format(
						attributes.map((key) => t(`staff.attr.${key}`)),
					),
				}),
			)
			.join(". ");
}

/** How good they would be in each post; the one they are in is framed. */
export function Posts({
	member,
	current,
	weights,
}: {
	member: Member;
	current: StaffRole | undefined;
	weights: Staff["weights"];
}) {
	const { t } = useTranslation();
	const help = usePostHelp(weights);
	return (
		<section aria-label={t("staff.posts")} className="grid shrink-0 gap-3">
			<h3 className="text-[14px] text-muted leading-none">
				{t("staff.posts")}
			</h3>
			<ul className="grid grid-cols-6 gap-1.5">
				{STAFF_ROLES.map((role) => {
					const value = member.levels[role];
					const here = role === current;
					return (
						<Tooltip key={role} focusable content={help(role)}>
							<li
								className={cn(
									"grid gap-3 border bg-surface/60 p-3 text-[13px]",
									here ? "border-action" : "border-transparent",
								)}
							>
								<span
									className={cn(
										"flex items-start gap-1.5 leading-tight",
										here ? "text-action" : "text-muted",
									)}
								>
									<PostIcon post={role} />
									<span className="min-h-[2.4em]">
										{t(`staff.role.${role}`)}
									</span>
								</span>
								<LevelFigure value={value} size={28} />
								<span aria-hidden="true" className="block h-[6px] bg-line">
									<span
										className={cn("block h-full", levelFill[levelOf(value)])}
										style={{ width: `${value}%` }}
									/>
								</span>
							</li>
						</Tooltip>
					);
				})}
			</ul>
		</section>
	);
}
