import {
	CONTRACT_VERSION,
	type OddsRequest,
	type OddsView,
	WIN_RANGE_STEP,
	type WinChance,
} from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { CircleHelp } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCore } from "../core";

// Plan 37 (#1658): the user's chances, before a series and around a draft. The
// core estimates them in the background, so this asks until they are final and
// says when it no longer looks.

const POLL_MS = 200;

type Asked = Exclude<OddsRequest, { screen: "cancel" }>;

interface Props {
	sessionId: number;
	params: Exclude<Asked, { screen: "result" }>;
	/** The heading over the range, for a centred layout. */
	stacked?: boolean;
}

const isFinal = (view: OddsView) =>
	"chance" in view ? view.chance?.provisional === false : view.after !== null;

/** Another plan of the same game: its chance before the draft still stands. */
const kept = (view: OddsView | null): OddsView | null =>
	view && "before" in view ? { before: view.before, after: null } : null;

export function useReading({
	sessionId,
	params,
}: {
	sessionId: number;
	params: Asked;
}) {
	const core = useCore();
	// As text: a new object that asks for the same is not a change.
	const asked = JSON.stringify([sessionId, params]);
	const [read, setRead] = useState<{
		asked: string;
		view: OddsView | null;
		failed: boolean;
	}>({ asked, view: null, failed: false });
	useEffect(() => {
		const [sessionId, params] = JSON.parse(asked) as [number, Asked];
		let closed = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const query = (params: OddsRequest) =>
			core.query({ v: CONTRACT_VERSION, sessionId, kind: "odds.view", params });
		async function poll() {
			const result = await query(params);
			if (closed) return;
			if (!result.ok) {
				const { code } = result.error;
				setRead((last) => {
					const view = last.asked === asked ? last.view : kept(last.view);
					// `wrong-action`: the series started and this screen is on its way
					// out, so a range already read stays as it was.
					const leaving =
						code === "wrong-action" && view && "chance" in view && view.chance;
					return { asked, view, failed: !leaving };
				});
				return;
			}
			const next = result.view as OddsView | null;
			setRead((last) => ({
				asked,
				view: next ?? kept(last.view),
				failed: false,
			}));
			if (!next || !isFinal(next)) timer = setTimeout(poll, POLL_MS);
		}
		void poll();
		return () => {
			closed = true;
			clearTimeout(timer);
			void query({ screen: "cancel" });
		};
	}, [core, asked]);
	return read.asked === asked ? read : { view: kept(read.view), failed: false };
}

export function useChanceText() {
	const { t } = useTranslation();
	return (chance: WinChance) =>
		chance.kind === "range"
			? t("odds.range", chance)
			: t(`odds.${chance.word}`);
}

const WORDS = {
	favorite: { rank: 2, tone: "text-good" },
	even: { rank: 1, tone: "text-text" },
	underdog: { rank: 0, tone: "text-bad" },
} as const;

/** By the centre of the range on screen, never by the estimate behind it. */
function rangeTone(centre: number) {
	if (centre >= 70) return "text-good";
	if (centre >= 60) return "text-good-soft";
	if (centre > 40) return "text-text";
	return centre > 30 ? "text-bad-soft" : "text-bad";
}

function toneOf(chance: WinChance | null | undefined) {
	if (!chance || chance.provisional) return "text-text";
	return chance.kind === "range"
		? rangeTone((chance.low + chance.high) / 2)
		: WORDS[chance.word].tone;
}

/** A single step of the range can be sampling noise (plan 37). */
const MOVED_POINTS = 2 * WIN_RANGE_STEP;

/** Both moments share the width and the shift, so the lower bounds compare. */
export function effectOf(before: WinChance, after: WinChance) {
	const steps =
		before.kind === "range" && after.kind === "range"
			? Math.trunc((after.low - before.low) / MOVED_POINTS)
			: before.kind === "word" && after.kind === "word"
				? WORDS[after.word].rank - WORDS[before.word].rank
				: 0;
	if (steps === 0) return { moved: "same", tone: "text-muted" } as const;
	return steps > 0
		? ({ moved: "up", tone: "text-good" } as const)
		: ({ moved: "down", tone: "text-bad" } as const);
}

/** As wide as the longest range or word, so nothing moves when it arrives. */
function Value({ chance }: { chance: WinChance | null | undefined }) {
	const text = useChanceText();
	return (
		<strong
			className={`min-w-[5.5em] font-bold text-[clamp(16px,1.15vw,22px)] tabular-nums ${toneOf(chance)}`}
		>
			{chance ? text(chance) : "—"}
		</strong>
	);
}

/** Texts that take turns in one place, as wide as the longest of them. */
function Turns(props: { first: string; second: string | null; done: boolean }) {
	const turn = (shown: boolean) =>
		({
			"aria-hidden": !shown,
			className: `[grid-area:1/1] ${shown ? "" : "invisible"}`,
		}) as const;
	return (
		<span className="grid min-w-0">
			<span {...turn(!props.done)}>{props.first}</span>
			{props.second && <span {...turn(props.done)}>{props.second}</span>}
		</span>
	);
}

/** Only the final reading is announced, not each step (U2). */
function Announced({ children }: { children: ReactNode }) {
	return (
		<span className="sr-only" aria-live="polite" aria-atomic="true">
			{children}
		</span>
	);
}

/** The chance of the series and the analyst who gives it. */
function SeriesChance(props: {
	view: Extract<OddsView, { name: string | null }> | null;
	pending: string;
}) {
	const { t } = useTranslation();
	const text = useChanceText();
	const { view, pending } = props;
	const chance = view?.chance;
	const done = chance?.provisional === false;
	return (
		<>
			<Value chance={chance} />
			<Turns
				first={pending}
				second={view?.name ? t("odds.analyst", { name: view.name }) : null}
				done={done}
			/>
			<Announced>
				{done && t("odds.announce", { value: text(chance) })}
			</Announced>
		</>
	);
}

/** The chance of the game before and after its draft, and what it changed. */
function GameChance(props: {
	view: Extract<OddsView, { before: WinChance }> | null;
	pending: string;
}) {
	const { t } = useTranslation();
	const text = useChanceText();
	const { view, pending } = props;
	const effect = view?.after && effectOf(view.before, view.after);
	return (
		<>
			<span>{t("odds.before")}</span>
			<Value chance={view?.before} />
			<span>{t("odds.after")}</span>
			<Value chance={view?.after} />
			<span className={`w-[14em] text-left ${effect?.tone ?? "text-muted"}`}>
				{effect ? t(`odds.${effect.moved}`) : pending}
			</span>
			<Announced>
				{view?.after &&
					effect &&
					t("odds.compare", {
						before: text(view.before),
						after: text(view.after),
						effect: t(`odds.${effect.moved}`),
					})}
			</Announced>
		</>
	);
}

/** What the core knows of the user's chances on this screen, as it narrows. */
export function WinProbability(props: Props) {
	const { t } = useTranslation();
	const { view, failed } = useReading(props);
	const pending = failed ? t("odds.failed") : t("odds.running");
	const plan = props.params.screen === "plan";
	const gap = props.stacked
		? "flex-col gap-1 text-center"
		: "gap-[clamp(10px,1vw,20px)]";
	return (
		<div
			data-odds=""
			aria-busy={!failed && !(view && isFinal(view))}
			className={`flex min-w-0 items-center whitespace-nowrap text-[clamp(14px,1vw,18px)] text-text ${gap} ${props.stacked ? "" : "h-9"}`}
		>
			<Tooltip focusable content={t("odds.hint")} side="top">
				<span className="inline-flex items-center gap-1.5 text-muted">
					<CircleHelp aria-hidden="true" className="size-4" />
					{t(plan ? "odds.game" : "odds.series")}
				</span>
			</Tooltip>
			<div className={`flex min-w-0 max-w-full items-center ${gap}`}>
				{plan ? (
					<GameChance
						view={view && "before" in view ? view : null}
						pending={pending}
					/>
				) : (
					<SeriesChance
						view={view && "chance" in view ? view : null}
						pending={pending}
					/>
				)}
			</div>
		</div>
	);
}
