import type { MatchEvent, Role, Side } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";
import { UltIcon } from "../assets/ult-icon";
import { TeamCrest } from "../draft/team-crest";
import type { EventPlayer } from "./event-player";
import type { TeamNames } from "./scoreboard";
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

/**
 * Who took part in a contest with an ultimate or a summoner spell on cooldown
 * (plan 08, #339, #374, #1497), team by team: each team that went in without
 * something has its own group, the team that missed more first. The same
 * resource of the same role missing on both sides tells nothing and is left
 * out. It shows as icons (#1014): the team's logo and name, «Without», then
 * each resource (the ultimate's champion icon or the spell's icon) with the
 * role icons of the players missing it. The sentence is the accessible name
 * and the tooltip.
 */
type ResourcesEvent = Pick<MatchEvent, "kind" | "side" | "onCooldown">;

/** What each team was missing, the team that missed more first. */
function missingByTeam(event: ResourcesEvent) {
	const { onCooldown } = event;
	return SIDES.map((side) => {
		const rivals = onCooldown?.[side === "blue" ? "red" : "blue"] ?? [];
		const missing = (onCooldown?.[side] ?? []).filter(
			(item) =>
				!rivals.some(
					(other) =>
						other.role === item.role && other.resource === item.resource,
				),
		);
		const resources = RESOURCES.flatMap((resource) => {
			const roles = missing
				.filter((item) => item.resource === resource)
				.map(({ role }) => role as Role);
			return roles.length > 0 ? [{ resource, roles }] : [];
		});
		return { side, resources, count: missing.length };
	})
		.filter(({ count }) => count > 0)
		.sort(
			(a, b) =>
				b.count - a.count ||
				Number(b.side === event.side) - Number(a.side === event.side),
		);
}

/**
 * The sentence of who went without an ultimate or a spell, team by team, or
 * none when nobody did. It names the icons' marker and, in the event's
 * tooltip, one of its points (#1050).
 */
export function resourcesSentence(
	event: ResourcesEvent,
	names: TeamNames,
	t: Translate,
	list: Intl.ListFormat,
) {
	const lead =
		event.kind === "fight" || event.kind === "gank" ? event.kind : "contest";
	const sentences = missingByTeam(event).map(({ side, resources }) =>
		t(`draft.match.resources.${lead}`, {
			team: names[side],
			missing: list.format(
				resources.map(({ resource, roles }) =>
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
				),
			),
		}),
	);
	return sentences.length > 0 ? sentences.join(" ") : null;
}

export function ResourcesNote({
	event,
	names,
	ids,
	players,
}: {
	event: ResourcesEvent;
	names: TeamNames;
	ids: TeamNames;
	/** Who plays each role, to show each ultimate with its champion's icon (#1183). */
	players?: ReadonlyMap<string, EventPlayer>;
}) {
	const { t, i18n } = useTranslation();
	const sentence = resourcesSentence(
		event,
		names,
		t,
		new Intl.ListFormat(i18n.language),
	);
	if (sentence === null) return null;
	const championOf = (side: Side, role: Role) =>
		[...(players?.values() ?? [])].find(
			(player) => player.side === side && player.role === role,
		);
	return (
		<Tooltip content={sentence}>
			<p
				role="img"
				aria-label={sentence}
				className="flex min-w-0 flex-col items-start gap-1 text-[13px]"
			>
				{missingByTeam(event).map(({ side, resources }) => (
					<span
						key={side}
						data-resource-team={side}
						data-side={side}
						className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1"
					>
						<span className="inline-flex max-w-full items-center gap-1.5">
							<TeamCrest
								id={ids[side]}
								name={names[side]}
								className="h-[18px] w-6 shrink-0 object-contain text-(--side)"
							/>
							<strong className="min-w-0 wrap-anywhere text-(--side)">
								{names[side]}
							</strong>
							<span className="text-muted">
								{t("draft.match.resources.without")}
							</span>
						</span>
						{resources.map(({ resource, roles }) => (
							<span
								key={resource}
								data-resource={resource}
								className="inline-flex flex-wrap items-center gap-1"
							>
								{resource === "ult" ? (
									roles.map((role) => {
										const champion = championOf(side, role);
										return (
											<span
												key={role}
												className="inline-flex items-center gap-1"
											>
												{champion ? (
													<UltIcon
														champion={champion.champion}
														name={champion.championName}
														small
													/>
												) : (
													<span className="font-bold text-muted">
														{t("draft.match.resources.ultShort")}
													</span>
												)}
												<TeamRoles side={side} roles={[role]} />
											</span>
										);
									})
								) : (
									<>
										<SpellIcon spell={resource} small />
										<TeamRoles side={side} roles={roles} />
									</>
								)}
							</span>
						))}
					</span>
				))}
			</p>
		</Tooltip>
	);
}
