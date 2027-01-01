import type { MatchEvent } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import { type ReactNode, useCallback, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { capitalize } from "../capitalize";
import { byWeight } from "../match/causes";
import { eventSecond } from "../match/fight-phases";
import { PlayIcon } from "../match/play-icon";
import { isPlayName } from "../match/play-marks";
import { PlayerPortrait } from "./board/player-card";
import { DraftVerdict } from "./draft-verdict";
import { ResultChart } from "./result-chart";
import { eventClock, type GameResult } from "./result-data";
import { disputeTitle, eventText } from "./result-event";
import { playerProfile, teamName, useSeriesOptions } from "./session";

type Dispute = GameResult["disputes"][number];
type CauseKey = MatchEvent["causes"][number]["key"];

/** A dispute can have over ten causes; past the first few they barely weighed. */
const ALSO_SHOWN = 3;

/**
 * What to say of each dispute, in the order they were played: the cause that
 * weighed most for its winner, unless a more decisive one said it already and
 * there is another. One nobody contested has none. One won with everything
 * against it, which is not why the game was won, is left out.
 */
function reasonsOf(disputes: readonly Dispute[]) {
	const told = new Set<CauseKey>();
	return disputes
		.flatMap((event) => {
			const causes = byWeight(event.causes);
			const helped = causes
				.filter(({ points }) => points > 0)
				.map(({ key }) => key);
			if (causes.length > 0 && helped.length === 0) return [];
			const main = helped.find((key) => !told.has(key)) ?? helped[0];
			if (main) told.add(main);
			const rest = helped.filter((key) => key !== main).slice(0, ALSO_SHOWN);
			return [{ event, main, rest }];
		})
		.sort((a, b) => eventSecond(a.event) - eventSecond(b.event));
}
type Reason = ReturnType<typeof reasonsOf>[number];

const keyOf = ({ event }: Reason) => `${eventSecond(event)}-${event.kind}`;

const causeText = (key: CauseKey, t: Translate) =>
	t(`draft.result.cause.${key}`, { defaultValue: key });

/** What it was, in a word or two: the icon already tells one dragon from another. */
function shortTitle({ drake: _type, ...event }: Dispute, t: Translate) {
	if (event.kind === "dragon" && event.soul)
		return t("draft.result.why.shortSoul");
	return disputeTitle(event, t);
}

function DisputeIcon({ event }: { event: Dispute }) {
	const size = "size-6";
	if (isObjectiveKind(event.kind))
		return <MapIcon kind={event.kind} drake={event.drake} size={size} />;
	if (isPlayName(event.kind))
		return <PlayIcon kind={event.kind} className={size} />;
	return <Swords aria-hidden="true" className={`${size} shrink-0`} />;
}

/** The words of a reason: a few on screen, the whole of it in the tooltip. */
function useReasonText(game: GameResult, { event, main, rest }: Reason) {
	const { t, i18n } = useTranslation();
	const options = useSeriesOptions();
	const chemistry =
		main === "chemistry" && game.chemistry?.favored === event.side
			? game.chemistry
			: undefined;
	const pair = chemistry?.pair.map((id) => ({
		id,
		handle: playerProfile(options, id)?.handle ?? id,
	}));
	const [a, b] = pair ?? [];
	const names = a && b && { a: a.handle, b: b.handle };
	const good = chemistry?.side === event.side;
	const uncontested = t("draft.match.numbers.noContest");
	const whole = names
		? t(`draft.result.why.${good ? "goodPair" : "badPair"}`, names)
		: main
			? causeText(main, t)
			: uncontested;
	const short = names
		? t(`draft.result.why.${good ? "shortGoodPair" : "shortBadPair"}`, names)
		: main
			? t(`draft.result.why.short.${main}`, { defaultValue: main })
			: uncontested;
	const also =
		rest.length > 0 &&
		t("draft.result.why.also", {
			causes: new Intl.ListFormat(i18n.language).format(
				rest.map((key) => causeText(key, t)),
			),
		});
	const start = (text: string) => capitalize(text, i18n.language);
	return {
		pair,
		play: shortTitle(event, t),
		heading: eventText(event, teamName(options, game[event.side]), t),
		reason: start(short),
		detail: [`${start(whole)}.`, also].filter(Boolean).join(" "),
	};
}

/** One dispute: its icon, or the pair that decided it, when, what and why. */
function Moment({ game, reason }: { game: GameResult; reason: Reason }) {
	const { event } = reason;
	const text = useReasonText(game, reason);
	return (
		<li className="flex min-w-0">
			<Tooltip focusable heading={text.heading} content={text.detail}>
				{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not an explanation. */}
				<div
					role="group"
					aria-label={text.heading}
					className="flex min-w-0 items-center gap-2.5"
				>
					<span data-lead="" className="flex shrink-0 gap-0.5">
						{text.pair?.map(({ id, handle }) => (
							<span key={id} data-portrait className="flex">
								<PlayerPortrait id={id} handle={handle} size="h-10 w-8" />
							</span>
						)) ?? (
							<span className="grid size-10 place-items-center bg-surface">
								<DisputeIcon event={event} />
							</span>
						)}
					</span>
					<div className="min-w-0">
						<p className="mb-0.5 text-[clamp(13px,0.85vw,17px)] text-muted leading-tight">
							<time className="font-bold text-action tabular-nums">
								{eventClock(event)}
							</time>{" "}
							{text.play}
						</p>
						<p className="text-balance font-semibold text-[clamp(15px,1vw,20px)] text-text leading-tight">
							{text.reason}
						</p>
					</div>
				</div>
			</Tooltip>
		</li>
	);
}

/**
 * The middle of what each item of a list starts with, in % of the list's
 * width. The items take the room their words need, so it has to be measured.
 * It follows the items the list mounts with: other items need another list.
 */
function useLeads() {
	const [leads, setLeads] = useState<readonly number[]>([]);
	const list = useCallback((element: HTMLUListElement) => {
		if (typeof ResizeObserver === "undefined") return;
		const measure = () => {
			const box = element.getBoundingClientRect();
			const next = [...element.querySelectorAll("[data-lead]")].map((lead) => {
				const { left, width } = lead.getBoundingClientRect();
				return (100 * (left + width / 2 - box.left)) / box.width;
			});
			setLeads((now) => (String(now) === String(next) ? now : next));
		};
		const observer = new ResizeObserver(measure);
		for (const item of [element, ...element.children]) observer.observe(item);
		measure();
		return () => observer.disconnect();
	}, []);
	return { list, leads };
}

/**
 * Why the game was won (#1784) and what the user's draft gave (#2258): the
 * disputes that decided it over the gold chart, each tied to its point of it.
 */
export function ResultWhy(props: {
	game: GameResult;
	mine?: string | null | undefined;
	/** The series on screen, while the core still knows its chances. */
	sessionId?: number | undefined;
	/** Under the chart, in the same scroll. */
	children?: ReactNode;
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const id = useId();
	const { game, mine, sessionId } = props;
	const { list, leads } = useLeads();
	const reasons = reasonsOf(game.disputes);
	const played = mine === game.blue || mine === game.red;
	return (
		<section
			aria-labelledby={id}
			className="flex min-h-0 flex-[1.3_1_0] scroll-edge flex-col bg-panel text-[clamp(14px,0.95vw,20px)]"
		>
			<div className="flex min-h-[238px] flex-1 flex-col px-3.5 py-2.5">
				<div className="flex flex-wrap items-center justify-between gap-x-3 text-[clamp(14px,0.9vw,18px)]">
					<h2
						id={id}
						className="font-bold font-display text-[clamp(19px,1.3vw,28px)] leading-tight tracking-heading"
					>
						{mine === game.winner
							? t("draft.result.why.won")
							: t("draft.result.why.other", {
									team: teamName(options, game.winner),
								})}
					</h2>
					{played && sessionId !== undefined && (
						<DraftVerdict sessionId={sessionId} game={game.game} />
					)}
				</div>
				<ul
					key={game.game}
					ref={list}
					aria-labelledby={id}
					className="mt-2 mb-1 grid grid-flow-col justify-between gap-x-3"
				>
					{reasons.map((reason) => (
						<Moment key={keyOf(reason)} game={game} reason={reason} />
					))}
				</ul>
				<ResultChart
					game={game}
					marks={reasons.map((reason, i) => ({
						id: keyOf(reason),
						second: eventSecond(reason.event),
						from: leads[i],
					}))}
					className="min-h-0 flex-1 p-0"
				/>
			</div>
			{props.children}
		</section>
	);
}
