import type { MatchEvent } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isObjectiveKind, MapIcon } from "../assets/map-icon";
import { capitalize } from "../capitalize";
import { PlayIcon } from "../match/play-icon";
import { isPlayName } from "../match/play-marks";
import { PlayerPortrait } from "./board/player-card";
import { DraftVerdict } from "./draft-verdict";
import { eventClock, type GameResult } from "./result-data";
import { disputeTitle, eventText } from "./result-event";
import { playerProfile, teamName, useSeriesOptions } from "./session";

type Dispute = GameResult["disputes"][number];
type CauseKey = MatchEvent["causes"][number]["key"];

/** A dispute can have over ten causes; past the first few they barely weighed. */
const ALSO_SHOWN = 3;

/** The second of the game it happened at: its minute is the one being played. */
export const secondOf = (event: Dispute) =>
	(event.minute - 1) * 60 + event.second;

/**
 * What to say of each dispute, in the order they were played: the cause that
 * weighed most for its winner, unless a more decisive one said it already and
 * there is another.
 */
export function reasonsOf(disputes: readonly Dispute[]) {
	const told = new Set<CauseKey>();
	return disputes
		.map((event) => {
			const helped = event.causes
				.filter(({ points }) => points > 0)
				.map(({ key }) => key);
			const main = helped.find((key) => !told.has(key)) ?? helped[0];
			if (main) told.add(main);
			const rest = helped.filter((key) => key !== main).slice(0, ALSO_SHOWN);
			return { event, main, rest };
		})
		.sort((a, b) => secondOf(a.event) - secondOf(b.event));
}
export type Reason = ReturnType<typeof reasonsOf>[number];

const causeText = (key: CauseKey, t: Translate) =>
	t(`draft.result.cause.${key}`, { defaultValue: key });

/** What it was, in a word or two: the icon already tells one dragon from another. */
function shortTitle({ drake: _type, ...event }: Dispute, t: Translate) {
	if (event.kind === "dragon" && event.soul)
		return t("draft.result.why.shortSoul");
	return disputeTitle(event, t);
}

export function DisputeIcon(props: { event: Dispute; size: string }) {
	const { event, size } = props;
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
	const whole = names
		? t(`draft.result.why.${good ? "goodPair" : "badPair"}`, names)
		: main && causeText(main, t);
	const short = names
		? t(`draft.result.why.${good ? "shortGoodPair" : "shortBadPair"}`, names)
		: main && t(`draft.result.why.short.${main}`, { defaultValue: main });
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
		reason: short && start(short),
		detail: [whole && `${start(whole)}.`, also].filter(Boolean).join(" "),
	};
}

/** One dispute: its icon, or the pair that decided it, when, what and why. */
export function Moment(props: {
	game: GameResult;
	reason: Reason;
	/** Plain, without what it was: something else on screen says it. */
	look: "row" | "cell" | "plain";
}) {
	const { game, reason, look } = props;
	const row = look === "row";
	const text = useReasonText(game, reason);
	const time = (
		<time className="font-bold text-action tabular-nums">
			{eventClock(reason.event)}
		</time>
	);
	const icon = (
		<span
			className={`grid shrink-0 place-items-center bg-surface ${row ? "size-7" : "size-10"}`}
		>
			<DisputeIcon event={reason.event} size={row ? "size-5" : "size-6"} />
		</span>
	);
	const faces = text.pair?.map(({ id, handle }) => (
		<span key={id} data-portrait className="flex">
			<PlayerPortrait
				id={id}
				handle={handle}
				size={row ? "h-7 w-6" : "h-10 w-8"}
			/>
		</span>
	));
	const why = (
		<p className="text-balance font-semibold text-[clamp(15px,1vw,20px)] leading-tight">
			{text.reason}
		</p>
	);
	return (
		<li className="flex min-w-0">
			<Tooltip focusable heading={text.heading} content={text.detail}>
				{row ? (
					// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not an explanation.
					<div
						role="group"
						aria-label={text.heading}
						className="grid w-full grid-cols-[auto_3em_minmax(0,1fr)_minmax(0,1.6fr)_3.25rem] items-center gap-x-3 text-[clamp(14px,0.9vw,18px)]"
					>
						{icon}
						{time}
						<span className="text-muted">{text.play}</span>
						{why}
						<span className="flex gap-0.5">{faces}</span>
					</div>
				) : (
					// biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not an explanation.
					<div
						role="group"
						aria-label={text.heading}
						className="flex min-w-0 items-center gap-2.5"
					>
						{faces ? <span className="flex gap-0.5">{faces}</span> : icon}
						<div className="min-w-0">
							<p className="mb-0.5 text-[clamp(13px,0.85vw,17px)] text-muted leading-tight">
								{time} {look === "cell" && text.play}
							</p>
							{why}
						</div>
					</div>
				)}
			</Tooltip>
		</li>
	);
}

/** Why the game was won, and what the user's draft gave (#1784, #2258). */
export function WhyHead(props: {
	id: string;
	game: GameResult;
	mine?: string | null | undefined;
	sessionId?: number | undefined;
}): ReactNode {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const { id, game, mine, sessionId } = props;
	const played = mine === game.blue || mine === game.red;
	return (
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
	);
}
