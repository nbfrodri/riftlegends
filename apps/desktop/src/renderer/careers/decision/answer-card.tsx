import type { OpenDilemma } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	HandCoins,
	Handshake,
	LockKeyhole,
	Target,
	Undo2,
	Wallet,
} from "lucide-react";
import { Fragment, type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { percent } from "../board-trust";
import { display, Share } from "../news/drawing-parts";
import type { Stake, Stakes } from "./stakes";

// One answer to a decision (plan 55, §4; #2090): what it gives in green, what
// it costs in red and, if it is a bet, the odds between both.

const ICONS = {
	transfers: HandCoins,
	wageCap: Wallet,
	target: Target,
	pledge: Handshake,
	withdrawn: Undo2,
} as const;

const toneOf = ({ isGain }: Stake) => (isGain ? "text-good" : "text-bad");

function Line({ stake, warning }: { stake: Stake; warning: string | null }) {
	const { t } = useTranslation();
	const { figure, what, when, chance } = stake;
	const Icon = ICONS[stake.of];
	return (
		<li className="grid grid-cols-[34px_minmax(0,1fr)] items-center gap-x-3 leading-snug">
			<span
				aria-hidden="true"
				className={cn(
					"row-start-1 grid size-[34px] place-items-center bg-canvas",
					toneOf(stake),
				)}
			>
				<Icon className="size-[19px]" />
			</span>
			<span className="grid min-w-0 gap-0.5">
				{figure && (
					<b
						className={cn(
							"text-[clamp(18px,1.5vw,27px)]",
							display,
							toneOf(stake),
						)}
					>
						{figure}
					</b>
				)}{" "}
				<span className="text-[clamp(13px,1vw,17px)]">{what}</span>{" "}
				{when && (
					<span className="flex items-baseline justify-between gap-2 text-[13px] text-muted leading-tight">
						{when}{" "}
						{chance !== undefined && (
							<b
								className={cn(
									"text-[clamp(17px,1.4vw,25px)]",
									display,
									toneOf(stake),
								)}
							>
								{t("career.trust.percent", { percent: percent(chance) })}
							</b>
						)}
					</span>
				)}{" "}
				{warning && (
					<span className="text-[13px] text-muted leading-tight">
						{warning}
					</span>
				)}
			</span>
		</li>
	);
}

/** What an answer brings; next to each other if it `isWide`. */
function StakeList({
	stakes: { pledge, odds, lines },
	warning,
	isWide = false,
}: {
	stakes: Stakes;
	warning: string | null;
	isWide?: boolean;
}) {
	// It is about the objective, whichever way it moves.
	const warned = lines.find(({ of }) => of === "target");
	const lost = lines.find(
		({ key, chance }) => chance !== undefined && key.startsWith("broken"),
	);
	return (
		<>
			{pledge && (
				<p className="flex items-center gap-2 text-[clamp(13px,1vw,17px)] leading-snug">
					<Handshake
						aria-hidden="true"
						className="size-[18px] shrink-0 text-muted"
					/>
					{pledge}
				</p>
			)}{" "}
			<ul
				className={cn(
					"min-h-0 flex-1",
					isWide
						? "flex flex-wrap items-center gap-x-10 gap-y-4 [&>li]:min-w-[200px]"
						: "flex flex-col justify-evenly gap-3",
				)}
			>
				{lines.map((stake, at) => (
					<Fragment key={stake.key}>
						{at > 0 && !isWide && (
							<li aria-hidden="true">
								{stake === lost && odds !== null ? (
									<Share value={odds} fill="bg-good" className="h-2 bg-bad" />
								) : (
									<i className="block h-px bg-line" />
								)}
							</li>
						)}{" "}
						<Line stake={stake} warning={stake === warned ? warning : null} />
					</Fragment>
				))}
			</ul>
		</>
	);
}

const box =
	"flex min-w-0 flex-col gap-3 border-2 px-3.5 py-3 text-left leading-snug";
const label = "font-bold text-[clamp(16px,1.25vw,22px)] leading-tight";

/** An answer to choose. One that is off can be read, and not chosen (R5). */
export function AnswerCard({
	group,
	name,
	blocked,
	isChosen,
	onChoose,
	...told
}: {
	group: string;
	name: string;
	stakes: Stakes;
	warning: string | null;
	blocked: OpenDilemma["options"][number]["blocked"];
	isChosen: boolean;
	onChoose: () => void;
}) {
	const { t } = useTranslation();
	const id = useId();
	const isOff = blocked !== undefined;
	return (
		<label
			className={cn(
				box,
				"has-focus-visible:outline-3 has-focus-visible:outline-action has-focus-visible:-outline-offset-6",
				isOff
					? "cursor-default border-line bg-panel"
					: isChosen
						? "press cursor-pointer border-action bg-canvas"
						: "press cursor-pointer border-line bg-surface hover:border-text",
			)}
		>
			<input
				type="radio"
				name={group}
				checked={isChosen}
				// Not `disabled`, or the keyboard could not reach why it is off.
				aria-disabled={isOff || undefined}
				aria-labelledby={`${id}-name`}
				aria-describedby={`${id}-body`}
				onChange={() => !isOff && onChoose()}
				className="sr-only"
			/>
			<b
				id={`${id}-name`}
				className={cn(label, isChosen && "text-action", isOff && "text-muted")}
			>
				{name}
			</b>
			<div id={`${id}-body`} className="flex min-h-0 flex-1 flex-col gap-3">
				<div
					className={cn(
						"flex min-h-0 flex-1 flex-col gap-3",
						isOff && "opacity-55",
					)}
				>
					<StakeList {...told} />
				</div>{" "}
				{isOff && (
					<p className="flex items-center gap-2 text-[13px] text-warn">
						<LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
						{t(`career.decision.blocked.${blocked}`)}
					</p>
				)}
			</div>
		</label>
	);
}

/** The answer that was given, framed as what is chosen. */
export function GivenAnswer({
	name,
	stakes,
	children,
}: {
	name: string;
	stakes: Stakes | null;
	children?: ReactNode;
}) {
	return (
		<div className={cn(box, "border-action bg-canvas")}>
			<b className={cn(label, "text-action")}>{name}</b>
			{stakes && <StakeList stakes={stakes} warning={null} isWide />}
			{children}
		</div>
	);
}
