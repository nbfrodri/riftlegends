import type { PlayerPersonality } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	Briefcase,
	CalendarDays,
	Coins,
	Gamepad2,
	HeartHandshake,
	House,
	type LucideIcon,
	MapPin,
	Scale,
	Shield,
	Swords,
	Trophy,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { PostIcon } from "../../staff-person";
import { sentences } from "../card-groups";
import { FADE, RingBand, WheelFrame } from "../wheel-frame";
import {
	arcPath,
	type GroupArc,
	RIM,
	slicePath,
	spread,
	translate,
} from "../wheel-geometry";
import { WheelSlider } from "../wheel-slider";
import type { ContractFile, Factor, Reason } from "./contract-data";
import {
	doubleText,
	effectWords,
	factorName,
	isGuessed,
	whyText,
} from "./factor-text";
import { postIn, postName } from "./posts";

// What a player minds (plan 17, F1; #1885), on the wheel of the cards: as wide
// as he minds it, out and green what is in favour of the user's club, in and
// red what is against.

const ICONS: Record<Factor, LucideIcon> = {
	money: Coins,
	ambition: Trophy,
	minutes: Gamepad2,
	home: MapPin,
	loyalty: Shield,
	stability: CalendarDays,
};
const PEOPLE: Record<PlayerPersonality, LucideIcon> = {
	loyal: HeartHandshake,
	ambitious: Trophy,
	mercenary: Coins,
	homebody: House,
	competitor: Swords,
	balanced: Scale,
};

/** Words fit in it, so it is wider than the one with figures. */
const HUB = 58;
const INNER = HUB + 4;
/** Where nothing is for nor against. */
const ZERO = 120;
/** The share of the way out, or in, of each step. */
const STEPS = [0, 0.35, 0.65, 1] as const;
/**
 * An offer that changes moves its slices (#1886). As transitions, a new change
 * goes on from wherever the last one is.
 */
const MOVE =
	"transition-[d,fill,transform] duration-200 ease-out motion-reduce:transition-none";
/** The icon goes on the empty side of its slice. */
const ICON = { size: 26, in: 91, out: 149 };

interface ContractWheelProps {
	file: ContractFile;
	reasons: readonly Reason[];
	lit: Factor | null;
	onLight: (factor: Factor | null) => void;
	/** In the middle with nothing lit, instead of what they are. */
	children?: ReactNode;
}

export function ContractWheel(props: ContractWheelProps) {
	const { file, reasons, lit, onLight, children } = props;
	const { t } = useTranslation();
	const read = useReading(file);
	const arcs = spread(reasons.map(({ weight }) => weight));
	const found = reasons.find(({ factor }) => factor === lit);
	const label = t("contract.wheel", { handle: file.person.handle });
	return (
		<div className="relative size-full">
			<WheelSlider
				label={label}
				count={reasons.length}
				textAt={(index) => {
					const reason = reasons[index];
					return reason && read(reason);
				}}
				lit={lit !== null}
				onLight={(index) =>
					onLight(index === null ? null : (reasons[index]?.factor ?? null))
				}
			/>
			<WheelFrame
				box="-210 -210 420 420"
				hubRadius={HUB}
				hub={
					<Hub file={file} reason={found}>
						{children}
					</Hub>
				}
				onLeave={() => onLight(null)}
			>
				{reasons.map((reason, index) => {
					const arc = arcs[index];
					return (
						arc && (
							<Slice
								key={reason.factor}
								reason={reason}
								name={factorName(reason, file, t)}
								ofStaff={file.person.kind === "staff"}
								arc={arc}
								lit={lit}
								onLight={onLight}
							/>
						)
					);
				})}
			</WheelFrame>
			{file.person.kind === "player" && (
				<p className="sr-only">
					{t("contract.personality", {
						personality: t(
							`player.personality.${file.person.market.personality}`,
						),
					})}
					{isGuessed(file) && ` (${t("staff.estimatedText")})`}
				</p>
			)}
			<ul aria-label={label} className="sr-only">
				{reasons.map((reason) => (
					<li key={reason.factor}>{read(reason)}</li>
				))}
			</ul>
		</div>
	);
}

/** A reason in words: which way, how much and why. */
function useReading(file: ContractFile) {
	const { t } = useTranslation();
	const marked = (text: string, estimated: boolean) =>
		estimated ? `${text} (${t("staff.estimatedText")})` : text;
	return (reason: Reason) => {
		const name = factorName(reason, file, t);
		const words = effectWords(reason, file, t);
		const effect = words?.way.toLocaleLowerCase();
		const said =
			effect === undefined
				? name
				: words?.much
					? t("contract.said", { name, effect, much: words.much })
					: t("contract.saidEven", { name, effect });
		const double = doubleText(reason, file, t);
		return sentences([
			marked(said, reason.estimated),
			whyText(reason, file, t),
			double && marked(double, isGuessed(file)),
		]);
	};
}

function Slice({
	reason: { factor, weight, effect, estimated },
	name,
	ofStaff,
	arc,
	lit,
	onLight,
}: {
	reason: Reason;
	name: string;
	ofStaff: boolean;
	arc: GroupArc;
	lit: Factor | null;
	onLight: (factor: Factor) => void;
}) {
	// The staff has a post where a player has the games he would play.
	const Icon = ofStaff && factor === "minutes" ? Briefcase : ICONS[factor];
	const isLit = lit === factor;
	const { size } = ICON;
	return (
		<g
			data-wedge={factor}
			data-share={weight}
			{...(lit && (isLit ? { "data-lit": true } : { "data-dim": true }))}
			onPointerMove={() => onLight(factor)}
			className={cn("group/slice data-dim:opacity-35", FADE)}
		>
			<RingBand
				arc={arc}
				band="fill-surface group-data-lit/slice:fill-line"
				text={cn("text-[17px]", weight > 1 && "font-bold")}
			>
				{name}
				{estimated && "*"}
			</RingBand>
			<path
				d={slicePath(arc, RIM, { inner: INNER })}
				className="fill-surface/40 group-data-lit/slice:fill-surface"
			/>
			<Effect effect={effect} arc={arc} />
			<path
				d={arcPath(arc, ZERO)}
				fill="none"
				strokeWidth={2}
				className={effect === 0 ? "stroke-line" : "stroke-text"}
			/>
			<g
				transform={translate(effect > 0 ? ICON.in : ICON.out, arc.mid)}
				className={MOVE}
			>
				<Icon
					x={-size / 2}
					y={-size / 2}
					width={size}
					height={size}
					className={
						effect > 0 ? "text-good" : effect < 0 ? "text-bad" : "text-muted"
					}
				/>
			</g>
		</g>
	);
}

/** From the line of zero, outwards or inwards; with none, a line on it. */
function Effect({ effect, arc }: { effect: number; arc: GroupArc }) {
	const share = STEPS[Math.abs(effect)] ?? 1;
	const [outer, inner] =
		effect > 0
			? [ZERO + share * (RIM - ZERO), ZERO]
			: [ZERO, ZERO - share * (ZERO - INNER)];
	return (
		<path
			{...(effect !== 0 && { "data-effect": effect })}
			d={slicePath(arc, outer, { inner })}
			fill={
				effect > 0
					? "var(--color-good)"
					: effect < 0
						? "var(--color-bad)"
						: "var(--color-line)"
			}
			className={MOVE}
		/>
	);
}

/** What they are or, with something lit, which way it goes. */
function Hub({
	file,
	reason,
	children,
}: {
	file: ContractFile;
	reason: Reason | undefined;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const words = reason && effectWords(reason, file, t);
	if (reason && words)
		return (
			<span className="grid justify-items-center gap-1.5 whitespace-nowrap leading-none">
				<b
					className={cn(
						"font-display text-[18px]",
						reason.effect > 0 && "text-good",
						reason.effect < 0 && "text-bad",
					)}
				>
					{words.way}
				</b>
				{words.much && (
					<span className="text-[14px] text-muted">{words.much}</span>
				)}
			</span>
		);
	if (children) return children;
	const { person } = file;
	if (person.kind === "staff") {
		const post = postIn(file, person);
		return (
			<span className="grid max-w-[108px] justify-items-center gap-1.5 text-center text-[15px] text-action leading-tight">
				<PostIcon
					post={post.role}
					position={"position" in post ? post.position : undefined}
					size={24}
				/>
				<b className="text-text">{postName(post, t)}</b>
			</span>
		);
	}
	const { personality } = person.market;
	const Icon = PEOPLE[personality];
	const word = t(`player.personality.${personality}`);
	return (
		<span className="grid justify-items-center gap-1.5 text-[15px] leading-none">
			<Icon size={34} className="text-action" />
			<b>
				{isGuessed(file) ? (
					<Tooltip content={t("staff.estimatedWhy")}>
						<span>{word}*</span>
					</Tooltip>
				) : (
					word
				)}
			</b>
		</span>
	);
}
