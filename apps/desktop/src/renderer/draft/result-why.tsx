import type { MatchEvent } from "@rift-legends/contracts";
import type { Translate } from "@rift-legends/i18n";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { Swords } from "lucide-react";
import { useId } from "react";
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

/**
 * What to say of each dispute: the cause that weighed most for its winner,
 * unless an earlier one said it already and there is another.
 */
function reasonsOf(disputes: readonly Dispute[]) {
	const told = new Set<CauseKey>();
	return disputes.map((event) => {
		const helped = event.causes
			.filter(({ points }) => points > 0)
			.map(({ key }) => key);
		const main = helped.find((key) => !told.has(key)) ?? helped[0];
		if (main) told.add(main);
		const rest = helped.filter((key) => key !== main).slice(0, ALSO_SHOWN);
		return { event, main, rest };
	});
}

const causeText = (key: CauseKey, t: Translate) =>
	t(`draft.result.cause.${key}`, { defaultValue: key });

function DisputeIcon({ event }: { event: Dispute }) {
	if (isObjectiveKind(event.kind))
		return <MapIcon kind={event.kind} drake={event.drake} size="size-4" />;
	if (isPlayName(event.kind))
		return <PlayIcon kind={event.kind} className="size-4" />;
	return <Swords aria-hidden="true" className="size-4 shrink-0" />;
}

/** The two players whose chemistry decided, side by side. */
function PairPortraits(props: {
	pair: readonly { id: string; handle: string }[];
}) {
	return (
		<span className="flex shrink-0 gap-0.5">
			{props.pair.map(({ id, handle }) => (
				<span key={id} data-portrait className="flex">
					<PlayerPortrait
						id={id}
						handle={handle}
						size="h-9 w-7 short:h-8 short:w-6"
					/>
				</span>
			))}
		</span>
	);
}

function Reason({
	game,
	reason: { event, main, rest },
}: {
	game: GameResult;
	reason: ReturnType<typeof reasonsOf>[number];
}) {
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
	const cause =
		chemistry && a && b
			? t(
					chemistry.side === event.side
						? "draft.result.why.goodPair"
						: "draft.result.why.badPair",
					{ a: a.handle, b: b.handle },
				)
			: main && causeText(main, t);
	const also =
		rest.length > 0
			? t("draft.result.why.also", {
					causes: new Intl.ListFormat(i18n.language).format(
						rest.map((key) => causeText(key, t)),
					),
				})
			: undefined;
	const text = eventText(event, teamName(options, game[event.side]), t);
	return (
		// Its first line never wraps, so it also sets the least width of its column.
		<li className={`flex ${pair ? "flex-[1.4]" : "flex-1"}`}>
			<Tooltip focusable heading={text} content={also}>
				{/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, not an explanation. */}
				<div
					role="group"
					aria-label={text}
					className="flex items-start gap-2 leading-[1.2]"
				>
					{pair && <PairPortraits pair={pair} />}
					<div>
						<p className="flex items-center gap-1.5 whitespace-nowrap text-muted">
							<time className="font-bold text-action tabular-nums">
								{eventClock(event)}
							</time>
							<DisputeIcon event={event} />
							{disputeTitle(event, t)}
						</p>
						{cause && (
							<p className="font-semibold">
								{capitalize(cause, i18n.language)}
							</p>
						)}
					</div>
				</div>
			</Tooltip>
		</li>
	);
}

/**
 * Why the game was won or lost (#1784): its decisive disputes, each with the
 * reason that weighed most, and what the user's draft gave (#2258).
 */
export function ResultWhy(props: {
	game: GameResult;
	/** The user's team; without it, or in a game of others, it is told neutrally. */
	mine?: string | null | undefined;
	/** The series on screen, while the core still knows its chances. */
	sessionId?: number | undefined;
}) {
	const { t } = useTranslation();
	const options = useSeriesOptions();
	const id = useId();
	const { game, mine, sessionId } = props;
	if (game.disputes.length === 0) return null;
	const played = mine === game.blue || mine === game.red;
	const heading = played
		? t(mine === game.winner ? "draft.result.why.won" : "draft.result.why.lost")
		: t("draft.result.why.neutral", { team: teamName(options, game.winner) });
	return (
		<section
			aria-labelledby={id}
			className="shrink-0 bg-panel p-3 text-[clamp(13px,0.85vw,18px)] short:py-1.5"
		>
			<div className="flex items-baseline justify-between gap-2">
				<h2
					id={id}
					className="font-bold font-display text-[clamp(19px,1.3vw,28px)] leading-tight tracking-heading short:leading-none"
				>
					{heading}
				</h2>
				{played && sessionId !== undefined && (
					<DraftVerdict sessionId={sessionId} game={game.game} />
				)}
			</div>
			<ul
				aria-labelledby={id}
				className="mt-1.5 flex gap-4 short:mt-1 short:gap-3"
			>
				{reasonsOf(game.disputes).map((reason, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the disputes keep the core's order
					<Reason key={i} game={game} reason={reason} />
				))}
			</ul>
		</section>
	);
}
