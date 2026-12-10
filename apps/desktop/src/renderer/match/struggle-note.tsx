import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { feedLine } from "./classes";
import { type EventPlayer, Participant } from "./event-player";

const SIDES = ["blue", "red"] as const;
/** Causes in the order the note names them. */
const CAUSES = [
	"composure",
	"experience",
	"resilience",
	"focus",
	"communication",
] as const;
/** Stands for a list item while the list is worded. */
const SLOT = "\u0000";

/**
 * Who felt the pressure in a contest (plan 08, P9; #767, #768): the living
 * players whose mental or communication took the most, grouped by cause and
 * shown as in the kill lines. The side with more comes first (the event's on a
 * tie), and the other team follows in its own sentence.
 */
export function StruggleNote({
	event,
	players,
}: {
	event: Pick<MatchEvent, "side" | "struggled">;
	players: ReadonlyMap<string, EventPlayer>;
}) {
	const { t, i18n } = useTranslation();
	const { struggled } = event;
	if (!struggled) return null;
	const list = new Intl.ListFormat(i18n.language);
	// Words the list joins its items with, around the items themselves.
	const join = (items: ReactNode[]) =>
		list
			.formatToParts(items.map(() => SLOT))
			.reduce<{ index: number; nodes: ReactNode[] }>(
				({ index, nodes }, part) =>
					part.type === "element"
						? { index: index + 1, nodes: [...nodes, items[index]] }
						: { index, nodes: [...nodes, part.value] },
				{ index: 0, nodes: [] },
			).nodes;
	const who = (side: Side, role: Role) => {
		const player = [...players.values()].find(
			(p) => p.side === side && p.role === role,
		);
		return player ? (
			<Participant player={player} id={player.handle} />
		) : (
			t(`draft.roles.role.${role}`)
		);
	};
	const phrase = (side: Side) =>
		join(
			CAUSES.flatMap((cause) => {
				const roles = struggled[side]
					.filter((item) => item.cause === cause)
					.map(({ role }) => role as Role);
				if (roles.length === 0) return [];
				return [
					<Fragment key={cause}>
						{join(roles.map((role) => who(side, role))).map((node, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the parts keep the list's order.
							<Fragment key={i}>{node}</Fragment>
						))}{" "}
						{t(`draft.match.struggled.${cause}`, { count: roles.length })}
					</Fragment>,
				];
			}),
		).map((node, i) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: the parts keep the list's order.
			<Fragment key={i}>{node}</Fragment>
		));
	// The catalog places the phrase in its sentence.
	const sentence = (lead: "lead" | "rivals", side: Side) => {
		const [before, after] = t(`draft.match.struggled.${lead}`, {
			struggled: SLOT,
		}).split(SLOT);
		return (
			<>
				{before}
				{phrase(side)}
				{after}
			</>
		);
	};
	const count = (side: Side) => struggled[side].length;
	const [first, second] = [...SIDES].sort(
		(a, b) => count(b) - count(a) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	return (
		<p className={`text-muted ${feedLine}`}>
			{sentence("lead", first)}
			{count(second) > 0 && <> {sentence("rivals", second)}</>}
		</p>
	);
}
