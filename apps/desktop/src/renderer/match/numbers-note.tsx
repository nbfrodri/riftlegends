import {
	type MatchEvent,
	ROLES,
	type Role,
	type Side,
} from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import type { DeadRoles } from "./respawns";
import type { TeamNames } from "./scoreboard";
import { TeamRoles } from "./team-roles";

const SIDES = ["blue", "red"] as const;

/**
 * Who was missing when a contest began, as the cause `numbers` of the event
 * (plan 08, #529): the side with fewer players up comes first, so "their"
 * is always the one that was short. It shows as a marker, «1 against 4» with
 * each team's role icons and the missing ones dimmed (#1014); the sentence is
 * the accessible name and the tooltip. The event's `down` mixes the dead with
 * the ones still busy in another fight; `dead` tells them apart (#2023).
 */
type NumbersEvent = Pick<MatchEvent, "kind" | "side" | "down">;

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
 * when nobody was missing. It names the marker and, in the event's
 * tooltip, one of its points (#1050).
 */
export function numbersSentence(
	event: NumbersEvent,
	dead: DeadRoles,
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
	const missing = (side: Side) => {
		const isDead = (role: Role) => dead[side].includes(role);
		const groups = [
			["dead", down[side].filter(isDead)],
			["busy", down[side].filter((role) => !isDead(role))],
		] as const;
		return list.format(
			groups
				.filter(([, items]) => items.length > 0)
				.map(([why, items]) =>
					t(`draft.match.numbers.${why}`, {
						count: items.length,
						roles: roles(items),
					}),
				),
		);
	};
	if (event.kind === "lane") {
		const short = SIDES.find((side) => down[side].length > 0) as Side;
		return t("draft.match.numbers.lane", { down: missing(short) });
	}
	const { first, second, up } = byPlayersUp(event, down);
	const text = t(
		event.kind === "fight"
			? "draft.match.numbers.fight"
			: "draft.match.numbers.contest",
		{
			short: up(first),
			long: up(second),
			down: missing(first),
		},
	);
	return down[first].length > 0 && down[second].length > 0
		? `${text} ${t("draft.match.numbers.rivals", { roles: roles(down[second]) })}`
		: text;
}

/**
 * One side of the marker (#1273): its crest, its role icons with the
 * missing dimmed and how many were up; the side in numbers disadvantage says so.
 */
function ContestSide({
	side,
	id,
	name,
	up,
	missing,
	outnumbered,
	mirror = false,
}: {
	/** The second side reads from its number outwards: «3 against 5 [icons] [crest]». */
	mirror?: boolean;
	side: Side;
	id: string;
	name: string;
	up: number;
	missing: readonly Role[];
	outnumbered: boolean;
}) {
	const parts = [
		<span key="crest" data-crest={id} className="flex">
			<TeamCrest id={id} name={name} className="h-5 w-5 object-contain" />
		</span>,
		<TeamRoles key="roles" side={side} roles={ROLES} missing={missing} tight />,
		<span key="up" data-up data-side={side} className="text-(--side)">
			{up}
		</span>,
	];
	return (
		<span
			data-contest-team={side}
			data-outnumbered={outnumbered ? "" : undefined}
			className="inline-flex items-center gap-0.5"
		>
			{mirror ? [...parts].reverse() : parts}
		</span>
	);
}

export function NumbersNote({
	event,
	dead,
	names,
	ids,
}: {
	event: NumbersEvent;
	/** Who was dead when it began, among all the players. */
	dead: DeadRoles;
	names: TeamNames;
	ids: TeamNames;
}) {
	const { t, i18n } = useTranslation();
	const { down } = event;
	const contest = numbersSentence(
		event,
		dead,
		t,
		new Intl.ListFormat(i18n.language),
	);
	if (!down || contest === null) return null;
	const order = event.kind === "lane" ? null : byPlayersUp(event, down);
	const outnumbered =
		order && order.up(order.first) < order.up(order.second)
			? order.first
			: null;
	const sentence = outnumbered
		? `${contest} ${t("draft.match.numbers.outnumbered", { team: names[outnumbered] })}`
		: contest;
	const marker = (
		children: ReactNode,
		layout = "flex flex-wrap items-center gap-x-1.5 gap-y-1",
	) => (
		<Tooltip content={sentence}>
			<p
				role="img"
				aria-label={sentence}
				className={`${layout} font-bold text-[13px]`}
			>
				{children}
			</p>
		</Tooltip>
	);
	if (!order) {
		const short = SIDES.find((side) => down[side].length > 0) as Side;
		return marker(
			<>
				<span className="font-normal text-muted">
					{t("draft.match.numbers.noContest")}
				</span>
				<TeamRoles side={short} roles={down[short]} missing={down[short]} />
			</>,
		);
	}
	const { first, second, up } = order;
	const part = (side: Side, mirror = false) => (
		<ContestSide
			side={side}
			id={ids[side]}
			name={names[side]}
			up={up(side)}
			missing={down[side]}
			outnumbered={side === outnumbered}
			mirror={mirror}
		/>
	);
	// One line for the matchup at 1280 and 1366 (#1273); the tag goes below it.
	return marker(
		<>
			<span
				data-matchup
				className="flex flex-nowrap items-center gap-1 whitespace-nowrap"
			>
				{part(first)}
				<span className="font-normal text-muted">
					{t("draft.match.numbers.versus")}
				</span>
				{part(second, true)}
			</span>
			{outnumbered && (
				<span
					data-outnumbered-tag
					className="font-semibold text-[12px] text-bad uppercase tracking-[0.04em]"
				>
					{t("draft.match.numbers.outnumberedTag")}
				</span>
			)}
		</>,
		"flex flex-col items-start gap-0.5",
	);
}
