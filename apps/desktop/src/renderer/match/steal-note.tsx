import type { MatchEvent } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";
import { feedLine } from "./classes";
import { type EventPlayer, Participant } from "./event-player";

/** The tag that marks a steal, in the feed and in the result: Smite's icon and «Steal» (#1015). */
export function StealTag() {
	const { t } = useTranslation();
	return (
		<strong className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-action py-px pr-1 pl-px font-bold text-[11px] text-action uppercase leading-4 tracking-[0.04em]">
			<SpellIcon spell="smite" size="size-4" />
			{t("draft.match.steal.tag")}
		</strong>
	);
}

/**
 * A steal in short (#1015): its tag and the Smite duel, the jungler who stole
 * against the one who defended, or alone when the defenders had no Smite. The
 * whole sentence stays for screen readers.
 */
export function StealNote({
	steal,
	players,
	variant,
}: {
	steal: NonNullable<MatchEvent["steal"]>;
	players: ReadonlyMap<string, EventPlayer>;
	variant: 0 | 1;
}) {
	const { t } = useTranslation();
	const thief = players.get(steal.jungler);
	const defender = steal.opposingSmite
		? [...players].find(
				([, p]) => p.role === "jungle" && p.side === steal.controllingSide,
			)
		: undefined;
	return (
		<p
			data-steal
			className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 ${feedLine}`}
		>
			<StealTag />
			<span aria-hidden="true" className="contents">
				<Participant player={thief} id={steal.jungler} />
				{!steal.opposingSmite && (
					<span className="text-muted">{t("draft.match.steal.alone")}</span>
				)}
				{defender && (
					<>
						<span className="text-muted">{t("draft.match.steal.versus")}</span>
						<Participant player={defender[1]} id={defender[0]} />
					</>
				)}
			</span>
			<span className="sr-only">
				{t(`draft.match.play.steal.${steal.opposingSmite ? variant : 2}`, {
					player: thief?.handle ?? steal.jungler,
				})}
			</span>
		</p>
	);
}
