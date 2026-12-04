import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TeamRoles } from "./team-roles";

const SIDES = ["blue", "red"] as const;

/**
 * Who was down when a contest began, as the cause `numbers` of the event
 * (plan 08, #529): the side with fewer players up comes first, so "their"
 * is always the one that was short. It shows as a marker, «1 against 4» with
 * each team's role icons and the dead ones dimmed (#1014); the sentence is the
 * accessible name and the tooltip.
 */
export function NumbersNote({
	event,
}: {
	event: Pick<MatchEvent, "kind" | "side" | "down">;
}) {
	const { t, i18n } = useTranslation();
	const { down } = event;
	if (!down) return null;
	const list = new Intl.ListFormat(i18n.language);
	const roles = (items: readonly Role[]) =>
		list.format(
			items.map((role) =>
				t("draft.match.numbers.of", {
					role: t(`draft.match.numbers.role.${role}`),
				}),
			),
		);
	const missing = (items: readonly Role[]) =>
		t("draft.match.numbers.down", {
			count: items.length,
			roles: roles(items),
		});
	const marker = (sentence: string, children: ReactNode) => (
		<Tooltip content={sentence}>
			<p
				role="img"
				aria-label={sentence}
				className="flex items-center gap-1.5 font-bold text-[13px]"
			>
				{children}
			</p>
		</Tooltip>
	);
	if (event.kind === "lane") {
		const short = SIDES.find((side) => down[side].length > 0) as Side;
		return marker(
			t("draft.match.numbers.lane", { down: missing(down[short]) }),
			<>
				<span className="font-normal text-muted">
					{t("draft.match.numbers.noContest")}
				</span>
				<TeamRoles side={short} roles={down[short]} dead={down[short]} />
			</>,
		);
	}
	const up = (side: Side) => 5 - down[side].length;
	const [first, second] = [...SIDES].sort(
		(a, b) => up(a) - up(b) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	const text = t(
		event.kind === "fight"
			? "draft.match.numbers.fight"
			: "draft.match.numbers.contest",
		{
			short: up(first),
			long: up(second),
			down: missing(down[first]),
		},
	);
	const sentence =
		down[first].length > 0 && down[second].length > 0
			? `${text} ${t("draft.match.numbers.rivals", { roles: roles(down[second]) })}`
			: text;
	return marker(
		sentence,
		<>
			<TeamRoles side={first} roles={ROLES} dead={down[first]} />
			<span data-side={first} className="text-(--side)">
				{up(first)}
			</span>
			<span className="font-normal text-muted">
				{t("draft.match.numbers.versus")}
			</span>
			<span data-side={second} className="text-(--side)">
				{up(second)}
			</span>
			<TeamRoles side={second} roles={ROLES} dead={down[second]} />
		</>,
	);
}
