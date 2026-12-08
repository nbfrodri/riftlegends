import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";
import { UltIcon } from "../assets/ult-icon";
import type { EventPlayer } from "./event-player";
import { TeamRoles } from "./team-roles";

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
 * It shows as icons (#1014): «Without», then each resource (the word «Ult» or
 * the spell's icon) with the role icons of each team that missed it. The
 * sentence is the accessible name and the tooltip.
 */
type ResourcesEvent = Pick<MatchEvent, "kind" | "side" | "onCooldown">;
type Translate = ReturnType<typeof useTranslation>["t"];

/** What each side was missing, the side that missed more first (#339, #374). */
function missingBySide(event: ResourcesEvent) {
	const { onCooldown } = event;
	const same = (a: Missing, b: Missing) =>
		a.role === b.role && a.resource === b.resource;
	const missing = (side: Side) =>
		(onCooldown?.[side] ?? []).filter(
			(item) =>
				!onCooldown?.[side === "blue" ? "red" : "blue"].some((other) =>
					same(item, other),
				),
		);
	const rolesOf = (side: Side, resource: Missing["resource"]) =>
		missing(side)
			.filter((item) => item.resource === resource)
			.map(({ role }) => role as Role);
	const count = (side: Side) => missing(side).length;
	const [first, second] = [...SIDES].sort(
		(a, b) => count(b) - count(a) || (a === event.side ? -1 : 1),
	) as [Side, Side];
	return { first, second, rolesOf, count };
}

/**
 * The sentence of who went without an ultimate or a spell, or none when
 * nobody did. It names the icons' marker and, in the event's tooltip, one of
 * its points (#1050).
 */
export function resourcesSentence(
	event: ResourcesEvent,
	t: Translate,
	list: Intl.ListFormat,
) {
	if (!event.onCooldown) return null;
	const { first, second, rolesOf, count } = missingBySide(event);
	if (count(first) === 0) return null;
	const phrase = (side: Side) =>
		list.format(
			RESOURCES.flatMap((resource) => {
				const roles = rolesOf(side, resource);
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
	const lead =
		event.kind === "fight"
			? "draft.match.resources.fight"
			: event.kind === "gank"
				? "draft.match.resources.gank"
				: "draft.match.resources.contest";
	return count(second) > 0
		? `${t(lead, { missing: phrase(first) })} ${t("draft.match.resources.rivals", { missing: phrase(second) })}`
		: t(lead, { missing: phrase(first) });
}

export function ResourcesNote({
	event,
	players,
}: {
	event: ResourcesEvent;
	/** Who plays each role, to show each ultimate with its champion's icon (#1183). */
	players?: ReadonlyMap<string, EventPlayer>;
}) {
	const { t, i18n } = useTranslation();
	const sentence = resourcesSentence(
		event,
		t,
		new Intl.ListFormat(i18n.language),
	);
	if (sentence === null) return null;
	const { first, second, rolesOf } = missingBySide(event);
	const championOf = (side: Side, role: Role) =>
		[...(players?.values() ?? [])].find(
			(player) => player.side === side && player.role === role,
		);
	return (
		<Tooltip content={sentence}>
			<p
				role="img"
				aria-label={sentence}
				className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px]"
			>
				<span className="text-muted">{t("draft.match.resources.without")}</span>
				{RESOURCES.filter((resource) =>
					[first, second].some((side) => rolesOf(side, resource).length > 0),
				).map((resource) => (
					<span
						key={resource}
						data-resource={resource}
						className="inline-flex items-center gap-1"
					>
						{resource === "ult" && players ? (
							// Each ultimate is its champion's own icon (#1183).
							[first, second].flatMap((side) =>
								rolesOf(side, resource).map((role) => {
									const champion = championOf(side, role);
									return (
										<span
											key={`${side}-${role}`}
											className="inline-flex items-center gap-1"
										>
											{champion && (
												<UltIcon
													champion={champion.champion}
													name={champion.championName}
													small
												/>
											)}
											<TeamRoles side={side} roles={[role]} />
										</span>
									);
								}),
							)
						) : (
							<>
								{resource === "ult" ? (
									<span className="font-bold text-muted">
										{t("draft.match.resources.ultShort")}
									</span>
								) : (
									<SpellIcon spell={resource} small />
								)}
								{[first, second]
									.filter((side) => rolesOf(side, resource).length > 0)
									.map((side) => (
										<TeamRoles
											key={side}
											side={side}
											roles={rolesOf(side, resource)}
										/>
									))}
							</>
						)}
					</span>
				))}
			</p>
		</Tooltip>
	);
}
