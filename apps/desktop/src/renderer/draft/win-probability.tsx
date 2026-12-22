import {
	CONTRACT_VERSION,
	type OddsRequest,
	type OddsView,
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

interface Props {
	sessionId: number;
	params: Exclude<OddsRequest, { screen: "cancel" }>;
	/** The heading over the range, for a centred layout. */
	stacked?: boolean;
}

/** Each setup or plan has its own lifetime, even within the same game. */
export function WinProbability(props: Props) {
	return (
		<Reading key={JSON.stringify([props.sessionId, props.params])} {...props} />
	);
}

const isFinal = (view: OddsView) =>
	"chance" in view ? !view.chance.provisional : view.after !== null;

function useReading({ sessionId, params: asked }: Props) {
	const core = useCore();
	// The key remounts on a change; a new object with the same text is not one.
	const [params] = useState(asked);
	const [view, setView] = useState<OddsView | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let closed = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const query = (params: OddsRequest) =>
			core.query({ v: CONTRACT_VERSION, sessionId, kind: "odds.view", params });
		async function poll() {
			const result = await query(params);
			if (closed) return;
			if (!result.ok) {
				// `wrong-action`: the series started and this screen is on its way out.
				setFailed(result.error.code !== "wrong-action");
				return;
			}
			const next = result.view as OddsView | null;
			setView(next);
			if (!next || !isFinal(next)) timer = setTimeout(poll, POLL_MS);
		}
		void poll();
		return () => {
			closed = true;
			clearTimeout(timer);
			void query({ screen: "cancel" });
		};
	}, [core, sessionId, params]);
	return { view, failed };
}

function useChanceText() {
	const { t } = useTranslation();
	return (chance: WinChance) =>
		chance.kind === "range"
			? t("odds.range", chance)
			: t(`odds.${chance.word}`);
}

/** Both moments share the width and the shift, so the lower bounds compare. */
const rank = (chance: WinChance) =>
	chance.kind === "range"
		? chance.low
		: { favorite: 2, even: 1, underdog: 0 }[chance.word];

function effectOf(before: WinChance, after: WinChance) {
	const moved = rank(after) - rank(before);
	if (moved === 0) return "odds.same";
	return moved > 0 ? "odds.up" : "odds.down";
}

/** As wide as the longest range or word, so nothing moves when it arrives. */
function Value({ chance }: { chance: WinChance | null | undefined }) {
	const text = useChanceText();
	return (
		<strong className="min-w-[5.5em] font-bold text-[clamp(16px,1.15vw,22px)] text-action tabular-nums">
			{chance ? text(chance) : "—"}
		</strong>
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
	view: Extract<OddsView, { chance: WinChance }> | null;
	pending: string;
}) {
	const { t } = useTranslation();
	const text = useChanceText();
	const { view, pending } = props;
	const done = view && isFinal(view);
	return (
		<>
			<Value chance={view?.chance} />
			{view?.name && <span className="truncate">{view.name}</span>}
			{!done && <span className="text-muted">{pending}</span>}
			<Announced>
				{done && t("odds.announce", { value: text(view.chance) })}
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
	const effect = view?.after && t(effectOf(view.before, view.after));
	return (
		<>
			<span>{t("odds.before")}</span>
			<Value chance={view?.before} />
			<span>{t("odds.after")}</span>
			<Value chance={view?.after} />
			<span className="w-[14em] text-left text-muted">{effect ?? pending}</span>
			<Announced>
				{view?.after &&
					t("odds.compare", {
						before: text(view.before),
						after: text(view.after),
						effect,
					})}
			</Announced>
		</>
	);
}

function Reading(props: Props) {
	const { t } = useTranslation();
	const { view, failed } = useReading(props);
	const pending = failed ? t("odds.failed") : t("odds.running");
	const plan = props.params.screen === "plan";
	return (
		<div
			data-odds=""
			aria-busy={!failed && !(view && isFinal(view))}
			className={`flex min-w-0 items-center whitespace-nowrap text-[clamp(14px,1vw,18px)] text-text ${props.stacked ? "flex-col gap-1 text-center" : "h-9 gap-[clamp(10px,1vw,20px)]"}`}
		>
			<Tooltip focusable content={t("odds.hint")} side="top">
				<span className="inline-flex items-center gap-1.5 text-muted">
					<CircleHelp aria-hidden="true" className="size-4" />
					{t(plan ? "odds.game" : "odds.series")}
				</span>
			</Tooltip>
			<div className="flex min-w-0 max-w-full items-center gap-[clamp(10px,1vw,20px)]">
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
