import type { MatchEvent, Spell } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { TrendingDown, TrendingUp } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { SpellIcon } from "../assets/spell-icon";
import { capitalize } from "../capitalize";
import { causeText, type DrakesTaken, NO_DRAKES } from "./drake-causes";
import { numbersSentence } from "./numbers-note";
import { resourcesSentence } from "./resources-note";
import type { DeadRoles } from "./respawns";

import type { TeamNames } from "./scoreboard";

type Cause = MatchEvent["causes"][number];

/** Causes that name a summoner spell (#374): the tag carries its icon (#875). */
const spells: Partial<Record<string, Spell>> = {
	flash: "flash",
	teleport: "teleport",
	ignite: "ignite",
	exhaust: "exhaust",
	heal: "heal",
	barrier: "barrier",
	cleanse: "cleanse",
	stealSmite: "smite",
	stealOpposingSmite: "smite",
};

/** Tags shown; the rest are only in the sentence, as the old summary did. */
const SHOWN = 3;

const GROUPS = {
	favored: { Icon: TrendingUp, color: "text-good" },
	against: { Icon: TrendingDown, color: "text-bad" },
} as const;

/** The plays where gold weighs far more than in a lane or the jungle (#1926). */
const HEAVY_GOLD: ReadonlySet<MatchEvent["kind"]> = new Set([
	"fight",
	"grub",
	"dragon",
	"herald",
	"baron",
	"elder",
	"siege",
	"tower",
	"inhibitor",
	"nexus",
]);

/** Whether gold weighed so in `event`: a tower that falls before 14:00 does in its lane (#2028). */
const heavyGold = ({ kind, minute }: Pick<MatchEvent, "kind" | "minute">) =>
	HEAVY_GOLD.has(kind) && (kind !== "tower" || minute > 14);

type Contest = Pick<
	MatchEvent,
	"kind" | "minute" | "side" | "down" | "onCooldown"
>;

function causeWeight(
	causes: readonly Cause[],
	language: string,
	small: string,
) {
	const total = causes.reduce((sum, { points }) => sum + Math.abs(points), 0);
	const percent = new Intl.NumberFormat(language, { style: "percent" });
	return (points: number) => {
		const share = Math.abs(points) / total;
		return share < 0.005 ? small : percent.format(share);
	};
}

/** Causes listed per section; the rest are counted. */
const LISTED = 5;

/**
 * The tooltip of the tags (#1050): a section for what helped, one for what
 * held back (each cause with its share of the total weight) and one for the contest (who was
 * missing and who went without an ultimate or a spell). A section with nothing
 * to say is left out.
 */
function CauseDetails({
	groups,
	contest,
	words,
	listed = LISTED,
}: {
	groups: readonly { sign: "favored" | "against"; items: readonly Cause[] }[];
	contest: readonly string[];
	/** What a cause is called, with the drake types of the event. */
	words: (cause: Cause) => string;
	/** Causes listed per section; unfolded in the feed, all of them (#1271). */
	listed?: number;
}) {
	const { t, i18n } = useTranslation();
	// The raw points are huge and mean nothing alone: show each cause's share.
	const weight = causeWeight(
		groups.flatMap(({ items }) => items),
		i18n.language,
		t("draft.match.causes.small"),
	);
	const sections: {
		key: "favored" | "against" | "contest";
		points: { text: string; weight: string | null }[];
		more: number;
	}[] = [
		...groups.map(({ sign, items }) => ({
			key: sign,
			points: items.slice(0, listed).map((cause) => ({
				text: words(cause),
				weight: weight(cause.points),
			})),
			more: Math.max(0, items.length - listed),
		})),
		{
			key: "contest" as const,
			points: contest.map((text) => ({ text, weight: null })),
			more: 0,
		},
	].filter(({ points }) => points.length > 0);
	const titles = {
		favored: t("draft.match.causes.favored"),
		against: t("draft.match.causes.against"),
		contest: t("draft.match.causes.contest"),
	};
	return (
		<span className="block space-y-1.5 text-left">
			{sections.map(({ key, points, more }) => (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not tooltip sections.
				<span key={key} role="group" aria-label={titles[key]} className="block">
					<h3
						className={`block font-bold text-[13px] ${key === "favored" ? "text-good" : key === "against" ? "text-bad" : ""}`}
					>
						{titles[key]}
					</h3>
					<ul className="list-disc pl-4">
						{points.map(({ text, weight }) => (
							<li key={text} className="marker:text-muted">
								{capitalize(text, i18n.language)}
								{weight !== null && (
									<b className="ml-1.5 font-bold tabular-nums">{weight}</b>
								)}
							</li>
						))}
						{more > 0 && (
							<li className="text-muted">
								{t("draft.match.moreCauses", { count: more })}
							</li>
						)}
					</ul>
				</span>
			))}
		</span>
	);
}

/**
 * Why an event went its way, at a glance (#1014): short tags in the colour of
 * their sign («Disponibles», «Peleas» in green, «Estructuras» in red). The whole
 * sentence («Helped by the players available and teamfighting. Held back by …»)
 * is the accessible name; the tooltip lists them by section (#1050). `causes` come weightiest first: only
 * the first three get a tag, and «and 4 more» says the sentence has the rest.
 */
export function CauseTags({
	causes,
	event,
	dead,
	names,
	drakes = NO_DRAKES,
}: {
	causes: readonly Cause[];
	event: Contest;
	/** Who was dead when the event began (#2023). */
	dead: DeadRoles;
	names: TeamNames;
	/** The dragons each side had when the event began (#911). */
	drakes?: DrakesTaken;
}) {
	const { t, i18n } = useTranslation();
	const [open, setOpen] = useState(false);
	const id = useId();
	const list = new Intl.ListFormat(i18n.language);
	const words = (cause: Cause) =>
		causeText(cause, { side: event.side, drakes }, t, list);
	const bySign = (items: readonly Cause[]) =>
		(["favored", "against"] as const)
			.map((sign) => ({
				sign,
				items: items.filter(({ points }) =>
					sign === "favored" ? points >= 0 : points < 0,
				),
			}))
			.filter(({ items }) => items.length > 0);
	const groups = bySign(causes);
	if (groups.length === 0) return null;
	const hidden = causes.length - SHOWN;
	const sentence = groups
		.map(({ sign, items }) =>
			t(`draft.match.${sign}`, {
				factor: list.format(items.map(words)),
			}),
		)
		.join(" ");
	const contest = [
		numbersSentence(event, dead, t, list),
		resourcesSentence(event, names, t, list),
		heavyGold(event) && causes.some(({ key }) => key === "gold")
			? t("draft.match.causes.goldWeight")
			: null,
	].filter((text): text is string => text !== null);
	const weight =
		hidden <= 0
			? causeWeight(causes, i18n.language, t("draft.match.causes.small"))
			: null;
	const description = weight
		? [
				...causes.map((cause) => `${words(cause)} ${weight(cause.points)}`),
				...contest,
			].join(". ")
		: undefined;
	const details = (
		<CauseDetails groups={groups} contest={contest} words={words} />
	);
	return (
		<>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
				<Tooltip extra={details}>
					<p
						role="img"
						aria-label={sentence}
						aria-description={description}
						tabIndex={hidden <= 0 ? 0 : undefined}
						className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-semibold text-[13px] focus-visible:outline-offset-1"
					>
						{bySign(causes.slice(0, SHOWN)).map(({ sign, items }) => {
							const { Icon, color } = GROUPS[sign];
							return (
								<span
									key={sign}
									data-sign={sign}
									className={`inline-flex flex-wrap items-center gap-x-2 ${color}`}
								>
									<Icon aria-hidden className="size-4 shrink-0" />
									{items.map(({ key }) => {
										const spell = spells[key];
										return (
											<span
												key={key}
												className="inline-flex items-center gap-1 whitespace-nowrap"
											>
												{spell && <SpellIcon spell={spell} small />}
												<span data-cause-tag>
													{t(`draft.match.causeTag.${key}`, {
														defaultValue: key,
													})}
												</span>
											</span>
										);
									})}
								</span>
							);
						})}
					</p>
				</Tooltip>
				{hidden > 0 && (
					<button
						type="button"
						aria-expanded={open}
						aria-controls={id}
						onClick={() => setOpen((value) => !value)}
						className="press cursor-pointer rounded-control px-1 text-[13px] text-muted hover:bg-surface hover:text-text"
					>
						{open
							? t("draft.match.fewerCauses")
							: t("draft.match.moreCauses", { count: hidden })}
					</button>
				)}
			</div>
			{open && (
				<div id={id} data-cause-details className="text-[13px]">
					<CauseDetails
						groups={groups}
						contest={contest}
						words={words}
						listed={Number.POSITIVE_INFINITY}
					/>
				</div>
			)}
		</>
	);
}
