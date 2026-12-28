import type { DraftView, SeriesOptions, Side } from "@rift-legends/contracts";
import {
	Tab,
	Tabs,
	TabsList,
	TabsPanel,
} from "@rift-legends/ui-kit/components/tabs";
import {
	type KeyboardEvent,
	type MouseEvent,
	memo,
	useCallback,
	useMemo,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { playSound } from "../../sound";
import { CountryFlag } from "../country-flag";
import { teamName, useDraftSession } from "../session";
import { TurnTimer } from "../turn-controls";
import {
	AI_PANEL_ID,
	AiDecisionPanel,
	useAiPanelOpen,
} from "./ai-decision-panel";
import { ChampionCardHint } from "./champion-card-hint";
import { ChampionInspection } from "./champion-inspection";
import { ChampionPool, type PoolChampion } from "./champion-pool";
import { HELP_PANEL_ID } from "./coach-help";
import {
	InspectionPanel,
	PlayerAttributes,
	PlayerPool,
	PlayerPortrait,
} from "./player-card";
import { PlayerPools } from "./player-pools";
import { type PlayerRef, TeamColumn } from "./team-column";
import { HELP_BUTTON, stepOf, type Turn, TurnBar } from "./turn-bar";

const BOARD_TABS = ["champions", "pools"] as const;
// The pool's tabs sit inside its panel: Caja segments with a full border and
// fill when selected (#376), at the size of the old pool heading.
const TAB =
	"rounded-control px-2.5 py-0.5 font-bold font-display text-[19px] tracking-heading data-active:bg-surface";
const PANEL =
	"flex min-h-0 flex-1 flex-col border-0 bg-transparent focus-visible:outline-0";

const draftTurn = (view: DraftView): Turn | null =>
	view.turn && "side" in view.turn && view.turn.action !== "roles"
		? view.turn
		: null;

function usePool(view: DraftView, options: SeriesOptions) {
	return useMemo(() => {
		const byId = new Map(options.champions.map((c) => [c.id, c]));
		return view.availability.map<PoolChampion>((entry) => ({
			id: entry.champion,
			name: byId.get(entry.champion)?.name ?? entry.champion,
			roles: byId.get(entry.champion)?.roles ?? [],
			positions: options.positions[entry.champion] ?? [],
			unavailable: entry.status === "free" ? null : entry.status,
		}));
	}, [view.availability, options.champions, options.positions]);
}

/** Clicks here keep the selection: champions, players, controls and open panels (#469). */
const KEEPS_ON_CLICK =
	"button, a, input, select, textarea, label, details, [data-champion-card], [data-keep-selection]";
/** Escape here keeps the selection: search, inspection bars and the champion card. */
const KEEPS_ON_ESCAPE =
	"input, select, textarea, details, [data-champion-card]";
/** The card of an option is over the help, and gives the focus back to it. */
const KEEPS_HELP = `#${HELP_PANEL_ID}, ${HELP_BUTTON}, [data-champion-card]`;
const inside = (target: EventTarget, selector: string) =>
	target instanceof Element && !!target.closest(selector);

/**
 * U3 and U5: the draft board. Both sides' picks and bans, the champion pool
 * and, on the user's turn, Confirm sends `draft.ban` or `draft.pick`. On the
 * AI's turn, or the coach's (plan 59), the board shows the acting team until
 * the core confirms its move.
 */
export function DraftBoard() {
	const { t } = useTranslation();
	const { view, options, mine, send, aiTurn, coached, coachTurn } =
		useDraftSession();
	const [selected, setSelected] = useState<string | null>(null);
	// No player is selected until a click (user request, 03-12).
	const [player, setPlayer] = useState<PlayerRef | null>(null);
	const [cardOpen, setCardOpen] = useState(false);
	const [aiOpen, setAiOpen] = useAiPanelOpen();
	// The turn the user asked about: the help closes when it passes (#2140).
	const [helpTurn, setHelpTurn] = useState<string | null>(null);
	if (!view) throw new Error("The draft board needs a series");
	const pool = usePool(view, options);
	const teams = useMemo(
		() =>
			[view.blue.team, view.red.team].flatMap(
				(id) => options.teams.find((team) => team.id === id) ?? [],
			),
		[view.blue.team, view.red.team, options.teams],
	);
	const select = useCallback(
		(id: string) => {
			// The coach chooses while they hold the draft (plan 59, U3).
			if (coached) return;
			setSelected(id);
			playSound("select");
		},
		[coached],
	);

	const showPlayer = useCallback((ref: PlayerRef) => {
		setPlayer(ref);
		setCardOpen(true);
	}, []);

	const shown = player;

	// The board handles dismissal and selection clearing for all tiles (S1).
	const clear = () => {
		setSelected(null);
		setPlayer(null);
		setCardOpen(false);
	};
	const turn = draftTurn(view);
	const myTurn = turn !== null && turn.team === mine && !coachTurn;
	const thisTurn = `${view.game}:${stepOf(view)}`;
	const helpOpen = myTurn && helpTurn === thisTurn;
	const clearOnClick = (event: MouseEvent) => {
		if (aiOpen && !inside(event.target, `#${AI_PANEL_ID}`)) setAiOpen(false);
		if (!inside(event.target, KEEPS_HELP)) setHelpTurn(null);
		if (!inside(event.target, KEEPS_ON_CLICK)) clear();
	};
	const clearOnEscape = (event: KeyboardEvent<HTMLDivElement>) => {
		if (
			event.key !== "Escape" ||
			event.currentTarget.querySelector("[data-champion-card]")
		)
			return;
		if (cardOpen && inside(event.target, "#player-card")) {
			setCardOpen(false);
			event.currentTarget
				.querySelector<HTMLElement>("#player-card > summary")
				?.focus();
		} else if (helpOpen) {
			setHelpTurn(null);
			event.currentTarget.querySelector<HTMLElement>(HELP_BUTTON)?.focus();
		} else if (aiOpen) setAiOpen(false);
		else if (!inside(event.target, KEEPS_ON_ESCAPE)) clear();
	};
	const choice = pool.find((c) => c.id === selected && c.unavailable === null);

	const confirm = () => {
		if (!turn || !myTurn || !choice) return Promise.resolve(false);
		const kind = turn.action === "ban" ? "draft.ban" : "draft.pick";
		// The refreshed availability clears the selection in the same render as the lockout.
		return send(kind, { team: turn.team, champion: choice.id });
	};

	const column = (side: Side) => {
		const team = view[side];
		// The AI's hover shows like the user's selection (#1010).
		const aiHover = aiTurn?.side === side ? aiTurn.hover : null;
		const picking =
			(myTurn || aiHover) && turn?.action === "pick" && turn.side === side
				? team.picks.length
				: null;
		return (
			<TeamColumn
				side={side}
				first={view.first === side}
				team={team}
				options={options}
				current={picking}
				banning={turn?.action === "ban" && turn.side === side}
				// The selection previews in the picking row or the active ban slot.
				preview={myTurn && turn.side === side ? (choice?.id ?? null) : aiHover}
				aiHover={aiHover}
				selected={shown?.team === team.team ? shown.role : null}
				onPlayer={showPlayer}
			/>
		);
	};

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: clears the selection on empty space; every control keeps its own handler.
		<div
			className="flex min-h-0 flex-[1_1_0px] flex-col gap-gap short:gap-3"
			onClick={clearOnClick}
			onKeyDown={clearOnEscape}
		>
			<Inspection
				player={shown}
				mine={mine}
				blue={view.blue}
				red={view.red}
				game={view.game}
				options={options}
				cardOpen={cardOpen}
				onCardOpen={setCardOpen}
				aiOpen={aiOpen}
				onAiOpen={setAiOpen}
				shownBefore={aiTurn?.from ?? null}
			/>
			<ChampionInspection>
				<TurnTimer />
				{column("blue")}
				<section
					aria-label={t("draft.board.pool")}
					className="flex min-h-0 min-w-0 flex-col bg-panel px-[15px] pt-[13px]"
				>
					<Tabs
						defaultValue="champions"
						className="flex min-h-0 flex-1 flex-col"
					>
						<div className="flex items-center justify-between gap-3.5">
							<TabsList label={t("draft.board.tabs")} className="mb-0">
								{BOARD_TABS.map((tab) => (
									<Tab key={tab} value={tab} className={TAB}>
										{t(`draft.board.${tab === "champions" ? "pool" : "pools"}`)}
									</Tab>
								))}
							</TabsList>
							<ChampionCardHint />
						</div>
						{/* Kept mounted: the search, filter and scroll survive a visit to Pools. */}
						<TabsPanel value="champions" keepMounted className={PANEL}>
							<ChampionPool
								champions={pool}
								selected={choice?.id ?? null}
								onSelect={select}
								locked={coached}
							/>
						</TabsPanel>
						<TabsPanel value="pools" className={PANEL}>
							<PlayerPools
								teams={teams}
								champions={pool}
								selected={choice?.id ?? null}
								onSelect={select}
								locked={coached}
							/>
						</TabsPanel>
					</Tabs>
					{turn && (
						<TurnBar
							turn={turn}
							view={view}
							mine={myTurn}
							selected={choice ?? null}
							onSelect={select}
							onConfirm={confirm}
							helpOpen={helpOpen}
							onHelpOpen={(open) => setHelpTurn(open ? thisTurn : null)}
							onHandOver={() => {
								setSelected(null);
								setHelpTurn(null);
							}}
						/>
					)}
				</section>
				{column("red")}
			</ChampionInspection>
		</div>
	);
}

/** The collapsible bars above the board: player card (U5) and AI read (#194). */
const Inspection = memo(function Inspection(props: {
	player: PlayerRef | null;
	mine: string | null;
	blue: DraftView["blue"];
	red: DraftView["red"];
	game: number;
	options: SeriesOptions;
	cardOpen: boolean;
	onCardOpen: (open: boolean) => void;
	aiOpen: boolean;
	onAiOpen: (open: boolean) => void;
	/** Facts from this position on are not on the board yet (#1010). */
	shownBefore: number | null;
}) {
	const { t } = useTranslation();
	const { options, player, blue, red } = props;
	const teams = useMemo(() => [blue, red], [blue, red]);
	const championNames = useMemo(
		() => new Map(options.champions.map((c) => [c.id, c.name])),
		[options.champions],
	);
	const rated = options.teams
		.find((team) => team.id === player?.team)
		?.players.find((p) => p.role === player?.role);
	return (
		<div className="grid grid-cols-[minmax(0,1.72fr)_minmax(0,1fr)] items-start gap-3">
			<InspectionPanel
				id="player-card"
				title={t("draft.board.playerCard")}
				note={
					player && (
						<>
							<CountryFlag country={rated?.nationality} />
							{t("draft.board.player", {
								handle: rated?.handle ?? "",
								team: teamName(options, player.team),
								role: t(`market.role.${player.role}`),
							})}
						</>
					)
				}
				open={props.cardOpen}
				onOpenChange={props.onCardOpen}
			>
				{rated ? (
					<div className="mt-2 flex items-start gap-3">
						<PlayerPortrait
							key={rated.id}
							id={rated.id}
							handle={rated.handle}
						/>
						<div className="min-w-0 flex-1">
							<PlayerAttributes
								attributes={rated.attributes}
								role={rated.role}
								estimated={rated.estimated}
							/>
							<PlayerPool pool={rated.pool} names={championNames} />
						</div>
					</div>
				) : (
					<p className="mt-2 text-[13px] text-muted">
						{t("draft.board.playerHint")}
					</p>
				)}
			</InspectionPanel>
			<AiDecisionPanel
				key={props.game}
				game={props.game}
				options={options}
				mine={props.mine}
				teams={teams}
				open={props.aiOpen}
				onOpenChange={props.onAiOpen}
				shownBefore={props.shownBefore}
			/>
		</div>
	);
});
