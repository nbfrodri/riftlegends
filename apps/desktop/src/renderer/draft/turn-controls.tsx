import { draftFacts, type Side } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useReducedMotion } from "@rift-legends/ui-kit/lib/use-reduced-motion";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { clockTime } from "../match/playback";
import { aiPace } from "../settings/ai-pace";
import { playSound } from "../sound";
import {
	COUNTDOWN_SECONDS,
	startCountdownTicks,
} from "../sound/countdown-ticks";
import { aiTempo } from "./broadcast/ai-tempo";
import { pacing } from "./broadcast/pacing";
import { COMPACT } from "./coach-control";
import { type AiDecided, aiPayload, useDraftSession } from "./session";

// Full class names, so Tailwind finds them. The glow follows the side colour.
const BAR = {
	blue: "bg-side-blue shadow-[0_0_8px_var(--color-side-blue)]",
	red: "bg-side-red shadow-[0_0_8px_var(--color-side-red)]",
} as const;
const steps = (seconds: number, turnMs: number) =>
	Math.round((seconds * 1000 * 1000) / turnMs) / 1000;

/**
 * The turn timer (#419): an 8 px line with a soft glow in the picking side's colour that shrinks from
 * both ends to the centre, laid over the gap above the board so it spans both
 * team columns and the pool without taking height. It animates its transform once over the whole turn;
 * with reduced motion it steps every second. The time left is screen-reader text.
 */
function Countdown(props: {
	side: Side;
	/** What the clock had when the coach took the turn, if they did. */
	leftMs: number | undefined;
	/** Leaves the clock with this much. */
	onStop: (leftMs: number) => void;
}) {
	const { t } = useTranslation();
	const { send } = useDraftSession();
	const reduced = useReducedMotion();
	const bar = useRef<HTMLDivElement>(null);
	// The length in Settings when the turn began (plan 32).
	const [turnMs] = useState(() => pacing.turnMs);
	const [startMs] = useState(props.leftMs ?? turnMs);
	const stopped = useRef(props.onStop);
	const turnEnd = useRef<number | null>(null);
	const [seconds, setSeconds] = useState(Math.ceil(startMs / 1000));
	useEffect(() => {
		const deadline = performance.now() + startMs;
		turnEnd.current = deadline;
		const tick = window.setInterval(() => {
			setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000)));
		}, 1000);
		// The client's tick over the last 10 s, from the same deadline (#505).
		const stopTicks = startCountdownTicks(deadline, () => playSound("tick"));
		const timeout = window.setTimeout(
			() => void send("draft.timeout", {}),
			startMs,
		);
		return () => {
			stopped.current(Math.max(0, deadline - performance.now()));
			window.clearInterval(tick);
			window.clearTimeout(timeout);
			stopTicks();
		};
	}, [send, startMs]);
	useLayoutEffect(() => {
		const line = bar.current;
		if (!line) return;
		if (reduced) {
			line.style.transitionProperty = "";
			line.style.transitionDuration = "";
			line.style.transitionTimingFunction = "";
			return;
		}
		const remaining =
			turnEnd.current === null
				? startMs
				: Math.max(0, turnEnd.current - performance.now());
		line.style.transform = `scaleX(${remaining / turnMs})`;
		// Commit the remaining length before starting its one transition to empty.
		line.getBoundingClientRect();
		line.style.transitionProperty = "transform";
		line.style.transitionDuration = `${remaining}ms`;
		line.style.transitionTimingFunction = "linear";
		line.style.transform = "scaleX(0)";
	}, [reduced, turnMs, startMs]);
	const urgent = seconds <= COUNTDOWN_SECONDS;
	return (
		<div
			role="timer"
			aria-label={t("draft.timer.label")}
			className="pointer-events-none absolute inset-x-0 bottom-full mb-1 h-2 bg-line/50"
		>
			<div
				ref={bar}
				data-timer-bar
				data-urgent={urgent || undefined}
				// Brighter in the last seconds, in step with the ticks (#505).
				className={`h-full origin-center ${BAR[props.side]} ${urgent ? "brightness-125" : ""}`}
				style={
					reduced
						? { transform: `scaleX(${steps(seconds, turnMs)})` }
						: undefined
				}
			/>
			<span className="sr-only">{clockTime(seconds)}</span>
		</div>
	);
}

/**
 * Lets the AI act on its own turns, and the coach on the user's while they
 * hold the draft (plan 59). It only shows a button, to try again a turn the
 * core rejected, for example with the disk full. At the fast pace, or to
 * choose a side or its roles, after a short pause. At the realistic pace
 * (#1010) the core decides its ban or pick at once and the board shows it as
 * `aiTempo` says: hovers first, the lock last.
 */
export function TurnControls() {
	const { t } = useTranslation();
	const {
		view,
		send,
		mine,
		coachTurn,
		present,
		presentation,
		decideAi,
		options,
	} = useDraftSession();
	const team = view?.turn?.team;
	// Handing the draft over during the rival's turn must not restart it.
	const acts = Boolean(mine && team && (team !== mine || coachTurn));
	const [rejected, setRejected] = useState<typeof view>(null);
	const [attempt, setAttempt] = useState(0);
	const place = useRef<HTMLDivElement>(null);
	const reduced = useReducedMotion();
	// Read when a turn starts: a new function must not restart it.
	const latest = useRef({ send, present, decideAi, options, reduced });
	latest.current = { send, present, decideAi, options, reduced };
	// On `view`, not its `turn`: two AI picks in a row have equal turns, which
	// the view query keeps as the same object.
	useEffect(() => {
		void attempt;
		setRejected(null);
		const turn = view?.turn;
		if (presentation || !acts || !turn) return;
		const { send, present, decideAi, options, reduced } = latest.current;
		const timers: number[] = [];
		const later = (ms: number, run: () => void) =>
			timers.push(window.setTimeout(run, ms));
		const stop = () => {
			for (const id of timers) window.clearTimeout(id);
		};
		if (
			aiPace.get() === "fast" ||
			turn.action === "side" ||
			turn.action === "roles"
		) {
			later(pacing.aiPauseMs, async () => {
				const ok = await send("draft.ai", aiPayload(turn.team, mine));
				if (!ok) setRejected(view);
				else if (turn.action === "side" && turn.options.length === 2)
					present("side");
			});
			return stop;
		}
		let live = true;
		let decided: AiDecided | null = null;
		// In a timeout, so an effect that is cleaned up at once never sends.
		later(0, async () => {
			const made = await decideAi();
			decided = made;
			if (!made) return setRejected(view);
			if (!live) return made.reveal();
			const fact = made.facts.find((f) => f.type === "ai.decided");
			const parsed = fact && draftFacts.schema.safeParse(fact);
			if (!parsed?.success || parsed.data.type !== "ai.decided")
				return made.reveal();
			const decision = parsed.data;
			const tempo = aiTempo({
				decision,
				personality:
					options.teams.find((team) => team.id === decision.team)?.coach
						?.personality ?? "balanced",
				pace: "realistic",
				reduced,
				turnMs: pacing.turnMs,
			});
			for (const beat of tempo.beats)
				later(beat.atMs, () => made.show(beat.hover));
			later(tempo.lockMs, made.reveal);
		});
		return () => {
			live = false;
			stop();
			// Leaving mid-turn shows the decision the core already made.
			decided?.reveal();
		};
	}, [view, mine, acts, presentation, attempt]);

	const stuck = acts && rejected !== null && rejected === view;
	return (
		// It keeps the focus when the button goes; empty, it takes no room.
		<div
			ref={place}
			tabIndex={-1}
			className={stuck ? "outline-0" : "absolute outline-0"}
		>
			{stuck && (
				<Button
					variant="secondary"
					className={COMPACT}
					onClick={() => {
						place.current?.focus();
						setAttempt((made) => made + 1);
					}}
				>
					{t("careers.retry")}
				</Button>
			)}
		</div>
	);
}

/** The turn timer above the board, on the user's own ban or pick (#419). */
export function TurnTimer() {
	const { view, timer, mine, coachTurn, presentation } = useDraftSession();
	// The coach may take the turn and give it back: the clock goes on (plan 59).
	const left = useRef<{ turn: string; ms: number } | null>(null);
	const turn = view?.turn;
	if (
		!view ||
		!timer ||
		presentation ||
		!turn ||
		turn.team !== mine ||
		coachTurn ||
		(turn.action !== "ban" && turn.action !== "pick")
	)
		return null;
	const id =
		turn.action +
		view[turn.side][turn.action === "ban" ? "bans" : "picks"].length;
	return (
		<Countdown
			key={id}
			side={turn.side}
			leftMs={left.current?.turn === id ? left.current.ms : undefined}
			onStop={(ms) => {
				left.current = { turn: id, ms };
			}}
		/>
	);
}
