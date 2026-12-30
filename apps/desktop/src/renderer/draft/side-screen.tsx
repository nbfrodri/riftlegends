import {
	CONTRACT_VERSION,
	draftFacts,
	type MatchPreview,
	type SideChoice,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import {
	Circle,
	CircleCheck,
	ListEnd,
	ListStart,
	Map as MapIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { CoreErrorMessage, useCoreQueries, useFacts } from "../core";
import { ChampionPortrait } from "./champion-portrait";
import { CoachControl, pressOnce } from "./coach-control";
import {
	CoachAdaptation,
	TeamPressure,
	useMatchPreview,
} from "./match-preview";
import { type GameResult, readGame } from "./result-data";
import { RetryTurn } from "./retry-turn";
import { championLabel, teamName, useDraftSession } from "./session";
import { SideSeriesPanel } from "./side-series-panel";
import { NamedCrest } from "./team-crest";

const panel = "flex flex-col gap-2 bg-panel p-3";
const panelTitle = "font-bold font-display text-lg tracking-heading";
const styles = {
	blue: { Icon: MapIcon, color: "text-side-blue" },
	red: { Icon: MapIcon, color: "text-side-red" },
	// Blue and red belong to the map sides only (#376): the draft order is neutral.
	first: { Icon: ListStart, color: "text-text" },
	last: { Icon: ListEnd, color: "text-text" },
};

function ChoiceCard({
	blueEdge,
	choice,
	name,
	checked,
	select,
}: {
	choice: SideChoice;
	blueEdge: boolean;
	name: string;
	checked: boolean;
	select: () => void;
}) {
	const { t } = useTranslation();
	const id = useId();
	const { Icon, color } = styles[choice];
	const Mark = checked ? CircleCheck : Circle;
	// The map side needs no words; the pick order lists its picks.
	const about = choice === "first" || choice === "last";
	const card = (
		<label
			className={`press relative cursor-pointer ${panel} h-full items-center justify-center text-center gap-[clamp(8px,1.6vh,20px)] px-[clamp(12px,1.6vw,32px)] hover:bg-surface has-[:checked]:bg-surface has-[:checked]:outline-2 has-[:checked]:outline-action has-[:focus-visible]:outline-3 outline-offset-[-2px]`}
		>
			<input
				type="radio"
				name={name}
				checked={checked}
				onChange={select}
				value={choice}
				aria-labelledby={id}
				aria-describedby={about || blueEdge ? `${id}-about` : undefined}
				className="absolute size-px opacity-0"
			/>
			<span className="flex items-center gap-[clamp(8px,0.8vw,16px)]">
				<Icon
					aria-hidden="true"
					className={`size-[clamp(20px,2.6vh,40px)] ${color}`}
				/>
				<b
					id={id}
					className="font-display text-[clamp(18px,1.7vw,36px)] leading-tight"
				>
					{t(`draft.side.${choice}`)}
				</b>
			</span>
			{/* In a corner, so it does not push the name off the middle. */}
			<Mark
				aria-hidden="true"
				className={`absolute top-2 right-2 size-[clamp(20px,2.4vh,36px)] ${checked ? "text-good" : "text-muted"}`}
			/>
			{blueEdge && (
				<span className="sr-only" id={`${id}-about`}>
					{t("draft.preview.blue")}
				</span>
			)}
			{about && (
				<span
					id={`${id}-about`}
					className="text-[clamp(14px,0.95vw,19px)] text-muted"
				>
					{t(`draft.side.${choice}.about`)}
				</span>
			)}
		</label>
	);
	return (
		<Tooltip disabled={!blueEdge} content={t("draft.preview.blue")}>
			{card}
		</Tooltip>
	);
}

type SideDecided = Extract<
	ReturnType<typeof draftFacts.schema.parse>,
	{ type: "ai.sideDecided" }
>;

/** A team's champions locked by fearless, grouped by the game they were played in (#434). */
function PlayedBy(props: {
	team: string;
	games: readonly { game: number; champions: readonly string[] }[];
}) {
	const { t } = useTranslation();
	const { options } = useDraftSession();
	return (
		<div className="flex min-w-0 flex-col gap-1.5 short:gap-1">
			<h3 className="font-bold">
				<NamedCrest
					id={props.team}
					name={teamName(options, props.team)}
					className="h-6 w-8"
				/>
			</h3>
			<ul
				aria-label={t("draft.side.playedBy", {
					team: teamName(options, props.team),
				})}
				className="flex flex-col gap-1 short:gap-0"
			>
				{props.games.map(({ game, champions }) => {
					const playedIn = t("draft.side.playedIn", { game });
					return (
						<li key={game} className="flex items-center gap-2">
							<span
								aria-hidden="true"
								className="w-14 shrink-0 text-[13px] text-muted"
							>
								{t("draft.score.game", { game })}
							</span>
							<ul aria-label={playedIn} className="flex flex-wrap gap-1.5">
								{champions.map((champion) => {
									const name = championLabel(options, champion);
									// Greyed portraits like the bans, named by their tooltip (#376).
									return (
										<li key={champion} className="flex">
											<Tooltip heading={name} content={playedIn}>
												<span className="flex rounded-control">
													<ChampionPortrait
														id={champion}
														label={name}
														size="ban"
														unavailable
													/>
												</span>
											</Tooltip>
										</li>
									);
								})}
							</ul>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

/** Who played what in the games already played, which fearless locks. */
function LockedChampions(props: {
	games: readonly GameResult[];
	teams: readonly string[];
}) {
	const { t } = useTranslation();
	const id = useId();
	const played = (team: string) =>
		props.games.map((game) => ({
			game: game.game,
			champions: game.lines
				.filter((l) => l.team === team)
				.map((l) => l.champion),
		}));
	return (
		<section aria-labelledby={id} className={panel}>
			<h2 id={id} className={panelTitle}>
				{t("draft.side.locked")}
			</h2>
			<div className="grid grid-cols-2 gap-gap">
				{props.teams.map((team) => (
					<PlayedBy key={team} team={team} games={played(team)} />
				))}
			</div>
		</section>
	);
}

/**
 * The games before the current one, from their `match.view`. The draft view
 * cannot tell: until the next draft starts, it still holds the last game.
 */
function usePlayedGames(count: number): GameResult[] {
	const { sessionId } = useDraftSession();
	const queries = useCoreQueries(
		Array.from({ length: count }, (_, i) => ({
			v: CONTRACT_VERSION,
			kind: "match.view",
			sessionId,
			params: { game: i + 1 },
		})),
	);
	return queries.flatMap(({ data }) => {
		const game = data ? readGame(data) : null;
		return game ? [game] : [];
	});
}

const PRIORITY_TEXT = {
	draw: "draft.side.byDraw",
	seed: "draft.side.bySeed",
	loss: "draft.side.byLoss",
} as const;

/** Why each team's coach or AI chose in `game`; with the coach drafting, both. */
function useReasons(
	game: number | undefined,
): ReadonlyMap<string, SideDecided> {
	const [decided, setDecided] = useState<readonly SideDecided[]>([]);
	useFacts((facts) => {
		for (const fact of facts) {
			if (fact.type !== "ai.sideDecided") continue;
			const parsed = draftFacts.schema.safeParse(fact);
			if (!parsed.success || parsed.data.type !== "ai.sideDecided") continue;
			const decision = parsed.data;
			setDecided((made) => [...made, decision]);
		}
	});
	return new Map(
		decided.filter((d) => d.game === game).map((d) => [d.team, d]),
	);
}

/** One of the two choices before the draft, with the reason of a coach. */
function Decision(props: {
	team: string;
	first: boolean;
	taken: SideChoice | undefined;
	reason: SideDecided | undefined;
	/** What weighs in this game. */
	preview: MatchPreview | null | undefined;
}) {
	const { t, i18n } = useTranslation();
	const { options } = useDraftSession();
	const { team, taken, reason, preview } = props;
	const pressed = preview?.teams.find(({ id }) => id === team);
	return (
		// What weighs on the team goes in equal columns on both sides, so the
		// decision stays in the middle of the card (#2229).
		<li className="group grid min-w-0 content-center items-center justify-items-center gap-x-1 bg-panel px-[clamp(12px,1.4vw,28px)] py-2 text-center text-[clamp(14px,1vw,20px)] short:py-1 [--aside:calc(2*clamp(48px,4vw,92px)+8px)] has-[>[data-aside]]:grid-cols-[minmax(var(--aside),1fr)_auto_minmax(var(--aside),1fr)] has-[>[data-aside]]:px-2">
			<div
				data-middle=""
				className="row-start-1 flex min-w-0 flex-col items-center gap-[clamp(2px,0.6vh,10px)] group-has-[>[data-aside]]:col-start-2"
			>
				<p className="text-[0.9em] text-muted">
					{t(props.first ? "draft.side.priority" : "draft.side.reply")}
				</p>
				<NamedCrest
					id={team}
					name={teamName(options, team)}
					className="h-[clamp(24px,4.4vh,64px)] w-[clamp(32px,5.8vh,84px)] shrink-0"
				/>
				<p className="font-bold font-display text-[clamp(18px,1.6vw,34px)] leading-tight">
					{t(taken ? `draft.side.${taken}` : "draft.side.awaiting")}
				</p>
				{reason && taken && (
					<small className="text-muted">
						{t("draft.side.reason", {
							reason: reason.components.length
								? new Intl.ListFormat(i18n.language).format(
										reason.components.map(({ key }) =>
											t(
												`draft.aiPanel.factor.${key}` as "draft.aiPanel.factor.meta",
											),
										),
									)
								: t("draft.side.variation"),
						})}
					</small>
				)}
				{preview?.adaptation?.team === team && (
					<CoachAdaptation adaptation={preview.adaptation} />
				)}
			</div>
			{preview && pressed && (
				<TeamPressure stage={preview.stage} team={pressed} />
			)}
		</li>
	);
}

/** Who drafts, and the user's next step when there is one. */
function SideFooter(props: {
	choosing: boolean;
	/** A coach or the AI is choosing now. */
	waiting: boolean;
	onNext: () => void;
}) {
	const { t } = useTranslation();
	return (
		<footer className="mt-auto flex items-center justify-end gap-3 border-line border-t pt-2">
			<CoachControl />
			<RetryTurn />
			{!props.waiting && (
				<Button {...pressOnce(props.onNext)}>
					{t(props.choosing ? "draft.side.confirm" : "draft.side.continue")}
				</Button>
			)}
		</footer>
	);
}

export function SideScreen() {
	const { t } = useTranslation();
	const { view, options, mine, coachTurn, rules, send, present, sessionId } =
		useDraftSession();
	const preview = useMatchPreview(sessionId);
	const [selected, select] = useState<SideChoice>("blue");
	const name = useId();
	const reasons = useReasons(view?.game);
	const games = usePlayedGames((view?.game ?? 1) - 1);
	if (!view) return null;

	const turn = view.turn?.action === "side" ? view.turn : null;
	const priority = view.choices[0]?.team ?? turn?.team;
	if (!priority) return null;
	const teams = [view.blue.team, view.red.team];
	const rival = priority === view.blue.team ? view.red.team : view.blue.team;
	const myTurn = turn?.team === mine && !coachTurn;
	const choices = turn?.options ?? [];
	const choice = choices.includes(selected) ? selected : choices[0];
	const confirm = async () => {
		if (!turn || !choice) return;
		if (
			(await send("side.choose", { team: turn.team, choice })) &&
			view.choices.length === 1
		)
			present("side");
	};
	return (
		<>
			<p role="status" className="font-semibold">
				<Trans
					t={t}
					i18nKey={PRIORITY_TEXT[view.priorityBy]}
					components={{
						team: (
							<NamedCrest
								id={priority}
								name={teamName(options, priority)}
								className="h-6 w-8"
							/>
						),
					}}
				/>
			</p>
			{preview.error && <CoreErrorMessage error={preview.error} />}
			{/* #876: like the draft board (#503), the screen fills the window. */}
			<div className="grid min-h-0 flex-[1_1_0px] grid-cols-[2fr_1fr] gap-gap">
				<div className="flex min-h-0 min-w-0 flex-col gap-3 short:gap-1">
					<ol
						aria-label={t("draft.side.decisions")}
						className="grid min-h-fit flex-1 grid-cols-2 gap-gap"
					>
						{[priority, rival].map((team, index) => (
							<Decision
								key={team}
								team={team}
								first={index === 0}
								taken={view.choices[index]?.choice}
								reason={reasons.get(team)}
								preview={preview.data}
							/>
						))}
					</ol>
					{turn && myTurn && (
						<div
							role="radiogroup"
							aria-label={t("draft.side.label", {
								team: teamName(options, turn.team),
							})}
							className="grid min-h-0 flex-1 grid-cols-2 gap-2 short:gap-1"
						>
							{choices.map((option) => (
								<ChoiceCard
									blueEdge={
										option === "blue" && (preview.data?.blueSide ?? 0) > 0
									}
									key={option}
									choice={option}
									name={name}
									checked={choice === option}
									select={() => select(option)}
								/>
							))}
						</div>
					)}
					{rules && rules.fearless !== "off" && view.game > 1 && (
						<LockedChampions
							games={games}
							teams={teams[1] === mine ? teams.reverse() : teams}
						/>
					)}
				</div>
				{rules && <SideSeriesPanel rules={rules} games={games} />}
			</div>
			<SideFooter
				choosing={turn !== null}
				waiting={turn !== null && !myTurn}
				onNext={() => (turn ? void confirm() : present(null))}
			/>
		</>
	);
}
