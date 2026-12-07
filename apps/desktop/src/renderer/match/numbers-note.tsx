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
type NumbersEvent = Pick<MatchEvent, "kind" | "side" | "down">;
type Translate = ReturnType<typeof useTranslation>["t"];

/** The side with fewer players up first; on a tie, the event's own side. */
function byPlayersUp(
	event: NumbersEvent,
	down: NonNullable<MatchEvent["down"]>,
) {
	const up = (side: Side) => 5 - down[side].length;
	const [first, second] = [...SIDES].sort(
		(a, b) => up(a) - up(b) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	return { first, second, up };
}

/**
 * The sentence of a contest's numbers, «Contested 1 against 4: …», or none
 * when the event records no deaths. It names the marker and, in the event's
 * tooltip, one of its points (#1050).
 */
export function numbersSentence(
	event: NumbersEvent,
	t: Translate,
	list: Intl.ListFormat,
) {
	const { down } = event;
	if (!down) return null;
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
	if (event.kind === "lane") {
		const short = SIDES.find((side) => down[side].length > 0) as Side;
		return t("draft.match.numbers.lane", { down: missing(down[short]) });
	}
	const { first, second, up } = byPlayersUp(event, down);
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
	return down[first].length > 0 && down[second].length > 0
		? `${text} ${t("draft.match.numbers.rivals", { roles: roles(down[second]) })}`
		: text;
}

export function NumbersNote({ event }: { event: NumbersEvent }) {
	const { t, i18n } = useTranslation();
	const { down } = event;
	const sentence = numbersSentence(
		event,
		t,
		new Intl.ListFormat(i18n.language),
	);
	if (!down || sentence === null) return null;
	const marker = (children: ReactNode) => (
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
			<>
				<span className="font-normal text-muted">
					{t("draft.match.numbers.noContest")}
				</span>
				<TeamRoles side={short} roles={down[short]} dead={down[short]} />
			</>,
		);
	}
	const { first, second, up } = byPlayersUp(event, down);
	return marker(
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
