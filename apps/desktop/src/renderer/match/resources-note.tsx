import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";

const SIDES = ["blue", "red"] as const;
/** Ultimates first, then the spells, always in this order. */
const RESOURCES = [
	"ult",
	"flash",
	"teleport",
	"ignite",
	"exhaust",
	"heal",
	"barrier",
	"cleanse",
	"ghost",
	"smite",
] as const;

type Missing = NonNullable<MatchEvent["onCooldown"]>["blue"][number];

/**
 * Who took part in a contest with an ultimate or a summoner spell on cooldown
 * (plan 08, #339, #374), as the numbers note says who was dead: the side that
 * missed more comes first, so "their" is always that one. The same resource
 * of the same role missing on both sides tells nothing and is left out.
 */
export function ResourcesNote({
	event,
}: {
	event: Pick<MatchEvent, "kind" | "side" | "onCooldown">;
}) {
	const { t, i18n } = useTranslation();
	const { onCooldown } = event;
	if (!onCooldown) return null;
	const list = new Intl.ListFormat(i18n.language);
	const same = (a: Missing, b: Missing) =>
		a.role === b.role && a.resource === b.resource;
	const missing = (side: Side) =>
		onCooldown[side].filter(
			(item) =>
				!onCooldown[side === "blue" ? "red" : "blue"].some((other) =>
					same(item, other),
				),
		);
	const phrase = (side: Side) =>
		list.format(
			RESOURCES.flatMap((resource) => {
				const roles = missing(side)
					.filter((item) => item.resource === resource)
					.map(({ role }) => role as Role);
				if (roles.length === 0) return [];
				return [
					t(`draft.match.resources.${resource}`, {
						count: roles.length,
						roles: list.format(
							roles.map((role) =>
								t("draft.match.numbers.of", {
									role: t(`draft.match.numbers.role.${role}`),
								}),
							),
						),
					}),
				];
			}),
		);
	const count = (side: Side) => missing(side).length;
	const [first, second] = [...SIDES].sort(
		(a, b) => count(b) - count(a) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	if (count(first) === 0) return null;
	const lead =
		event.kind === "fight"
			? "draft.match.resources.fight"
			: event.kind === "gank"
				? "draft.match.resources.gank"
				: "draft.match.resources.contest";
	return (
		<p className="text-muted">
			{t(lead, { missing: phrase(first) })}
			{count(second) > 0 && (
				<> {t("draft.match.resources.rivals", { missing: phrase(second) })}</>
			)}
		</p>
	);
}
