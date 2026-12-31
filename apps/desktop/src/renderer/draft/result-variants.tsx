// THROWAWAY: three looks of the reasons of a game, to choose one (#2258). Set
// `why-variant` (A, B or C) in localStorage. The chosen one stays; this goes.
import { type ReactNode, useId, useSyncExternalStore } from "react";
import { type ChartMarks, GoldChart } from "../match/gold-chart";
import { eventClock, type GameResult } from "./result-data";
import {
	DisputeIcon,
	Moment,
	type Reason,
	reasonsOf,
	secondOf,
	WhyHead,
} from "./result-why";
import { teamName, useSeriesOptions } from "./session";

export type Variant = "A" | "B" | "C";
const read = (): Variant => {
	const chosen = localStorage.getItem("why-variant");
	return chosen === "A" || chosen === "B" ? chosen : "C";
};
/** Read again on a `why-variant` event, to compare them on the same game. */
export const useWhyVariant = () =>
	useSyncExternalStore((changed) => {
		window.addEventListener("why-variant", changed);
		return () => window.removeEventListener("why-variant", changed);
	}, read);

interface Props {
	game: GameResult;
	mine?: string | null | undefined;
	sessionId?: number | undefined;
	/** Under the chart, in the same scroll: the stolen objectives. */
	children?: ReactNode;
}

/** Labels at least `apart` from each other and inside, near their points. */
function spread(at: readonly number[], apart: number, edge: number) {
	const placed: number[] = [];
	for (const x of at)
		placed.push(Math.max(x, edge, (placed.at(-1) ?? -apart) + apart));
	for (let i = placed.length - 1, max = 100 - edge; i >= 0; i--) {
		placed[i] = Math.min(placed[i] ?? 0, max);
		max = (placed[i] ?? 0) - apart;
	}
	return placed;
}

function Chart(props: Props & { marks: ChartMarks; captionLast?: boolean }) {
	const options = useSeriesOptions();
	const { game } = props;
	const snapshots = game.snapshots ?? [];
	if (snapshots.length < 2) return null;
	return (
		<GoldChart
			snapshots={snapshots}
			index={snapshots.length - 1}
			names={{
				blue: teamName(options, game.blue),
				red: teamName(options, game.red),
			}}
			duration={game.duration}
			teamLabels
			marks={props.marks}
			captionLast={props.captionLast ?? false}
			className="min-h-0 flex-1 p-0"
		/>
	);
}

/** Three columns, the one that names a pair wider. */
const sharesOf = (game: GameResult, reasons: readonly Reason[]) =>
	reasons.map(({ event, main }) =>
		main === "chemistry" && game.chemistry?.favored === event.side ? 1.5 : 1,
	);

function Moments(
	props: Props & { reasons: readonly Reason[]; id: string; look?: "plain" },
) {
	const shares = sharesOf(props.game, props.reasons);
	return (
		<ul
			aria-labelledby={props.id}
			className="grid gap-x-3"
			style={{ gridTemplateColumns: shares.map((n) => `${n}fr`).join(" ") }}
		>
			{props.reasons.map((reason) => (
				<Moment
					key={secondOf(reason.event)}
					game={props.game}
					reason={reason}
					look={props.look ?? "cell"}
				/>
			))}
		</ul>
	);
}

function Panel(props: { id: string; steals: ReactNode; children: ReactNode }) {
	return (
		<section
			aria-labelledby={props.id}
			className="flex min-h-0 flex-[1.3_1_0] scroll-edge flex-col bg-panel text-[clamp(14px,0.95vw,20px)]"
		>
			<div className="flex min-h-[238px] flex-1 flex-col px-3.5 py-2.5">
				{props.children}
			</div>
			{props.steals}
		</section>
	);
}

/** A: the moments as labels on the curve, and a cell for each one under it. */
export function VariantA(props: Props) {
	const id = useId();
	const reasons = reasonsOf(props.game.disputes);
	const place = (at: readonly number[]) => spread(at, 15, 7);
	return (
		<Panel id={id} steals={props.children}>
			<WhyHead id={id} {...props} />
			<Chart
				{...props}
				marks={{
					seconds: reasons.map(({ event }) => secondOf(event)),
					anchors: place,
					lane: (at) => (
						<div aria-hidden="true" className="h-5">
							{place(at).map((x, i) => {
								const event = reasons[i]?.event;
								return (
									event && (
										<span
											key={x}
											className="absolute flex -translate-x-1/2 items-center gap-1 font-bold text-[13px] text-action tabular-nums leading-5"
											style={{ left: `${x}%` }}
										>
											<DisputeIcon event={event} size="size-4" />
											{eventClock(event)}
										</span>
									)
								);
							})}
						</div>
					),
				}}
			/>
			<div className="mt-2">
				<Moments {...props} reasons={reasons} id={id} look="plain" />
			</div>
		</Panel>
	);
}

/** B: a row for each moment, in a panel of its own. */
export function VariantB(props: Props) {
	const id = useId();
	return (
		<section
			aria-labelledby={id}
			className="flex min-h-[122px] shrink basis-[clamp(122px,21vh,230px)] flex-col bg-panel px-3 py-2"
		>
			<WhyHead id={id} {...props} />
			<ul
				aria-labelledby={id}
				className="mt-1 grid flex-1 grid-rows-3 divide-y divide-line [&>li]:items-center"
			>
				{reasonsOf(props.game.disputes).map((reason) => (
					<Moment
						key={secondOf(reason.event)}
						game={props.game}
						reason={reason}
						look="row"
					/>
				))}
			</ul>
		</section>
	);
}

/** C: the moments head the chart, each tied by a line to its point of it. */
export function VariantC(props: Props) {
	const id = useId();
	const reasons = reasonsOf(props.game.disputes);
	const shares = sharesOf(props.game, reasons);
	return (
		<Panel id={id} steals={props.children}>
			<WhyHead id={id} {...props} />
			<div className="mt-2 mb-1">
				<Moments {...props} reasons={reasons} id={id} />
			</div>
			<Chart
				{...props}
				captionLast
				marks={{
					seconds: reasons.map(({ event }) => secondOf(event)),
					// The middle of the icon each cell starts with; the plot is 92 % wide.
					anchors: () => {
						const all = shares.reduce((sum, n) => sum + n, 0);
						let before = 0;
						return shares.map((n) => {
							const start = before;
							before += n;
							return (3.8 + (100 * start) / all) / 0.92;
						});
					},
				}}
			/>
		</Panel>
	);
}
