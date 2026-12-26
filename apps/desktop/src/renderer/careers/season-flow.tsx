import type { CareerFinances } from "@rift-legends/contracts";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import {
	type CSSProperties,
	type ReactNode,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { TeamCrest } from "../draft/team-crest";
import { type Moved, toneOf, useClubFans, withSign } from "../fans/club-fans";
import { useMoney } from "../money";
import { Figure, type FigureDetail } from "./figure";
import type { FinanceDetails } from "./finance-details";
import type { SeasonFlow as Flow } from "./finance-flow";
import { FlowBands, type FlowColumns } from "./flow-bands";
import { type Band, layoutFlow } from "./flow-layout";

// The season's money in three steps: where it comes from, how it is shared
// and where it goes (plan 30, U1). The bands are only drawn: the three lists
// say the same with their titles.

/** Room over the flow for the titles of its columns, px. */
const TITLES = 26;

function useSize() {
	const ref = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState({ width: 0, height: 0 });
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element || typeof ResizeObserver === "undefined") return;
		const measure = () =>
			setSize({ width: element.clientWidth, height: element.clientHeight });
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		measure();
		return () => observer.disconnect();
	}, []);
	return { ref, ...size };
}

const columnsIn = (width: number): FlowColumns => ({
	source: width * 0.215,
	club: { x: width * 0.36, width: 74 },
	pot: { x: width * 0.52, width: width * 0.19 },
	use: width * 0.8,
});

const label =
	"absolute flex items-center gap-2 whitespace-nowrap text-[clamp(13px,1vw,17px)] leading-none";
/** Centred on its band, however thin it is. */
const beside = ({ middle }: Band) => ({ top: middle, translate: "0 -50%" });

/** What the fans or the sponsors bring in more than last year, or less. */
function SourceChange({
	change,
	source,
}: {
	change: Moved["change"] | undefined;
	source: string;
}) {
	const { short } = useMoney();
	if (!change || (source !== "fans" && source !== "sponsorship")) return null;
	const amount = change[source];
	if (!amount) return null;
	return (
		<span
			className={cn(
				"ml-auto font-semibold text-[clamp(12px,0.92vw,15px)]",
				toneOf(amount),
			)}
		>
			{withSign(amount, short(Math.abs(amount)))}
		</span>
	);
}

export function SeasonFlow({
	sessionId,
	finances,
	flow,
	details,
	teamName,
}: {
	sessionId: number;
	finances: CareerFinances;
	flow: Flow;
	details: FinanceDetails;
	teamName: string;
}) {
	const { t } = useTranslation();
	const { short, money } = useMoney();
	const id = useId();
	const change = useClubFans(sessionId, finances.team).data?.moved?.change;
	const sourceDetail = (source: Flow["sources"][number]): FigureDetail => {
		const detail = details.source(source);
		const { key } = source;
		const amount = key === "fans" || key === "sponsorship" ? change?.[key] : 0;
		return amount
			? {
					...detail,
					note: t("career.fans.change", {
						amount: withSign(amount, money(Math.abs(amount))),
					}),
				}
			: detail;
	};
	const { ref, width, height } = useSize();
	const layout = layoutFlow(
		{
			sources: flow.sources.map(({ value }) => value),
			pots: flow.pots.map(({ value }) => value),
			uses: flow.uses.map(({ pot, value }) => ({
				pot: flow.pots.findIndex(({ key }) => key === pot),
				value,
			})),
		},
		Math.max(0, height - TITLES),
	);
	const at = columnsIn(width);
	return (
		<section
			ref={ref}
			aria-labelledby={id}
			className="relative min-h-0 min-w-0 flex-1"
		>
			<h2 id={id} className="sr-only">
				{t("career.finances.flow")}
			</h2>
			<FlowBands
				width={width}
				top={TITLES}
				at={at}
				layout={layout}
				tones={flow.uses.map(({ key }) =>
					key === "waiting" || key === "free" ? key : "spent",
				)}
			/>
			<Step title={t("career.finances.step.in")} left={0}>
				{flow.sources.map((source, i) => (
					<Label
						key={source.key}
						detail={sourceDetail(source)}
						className={cn(label, "justify-between")}
						style={{
							left: 0,
							width: at.source - 10,
							...place(layout.sources[i], beside),
						}}
					>
						{(name) => (
							<>
								<span className="text-muted">{name}</span>
								<SourceChange change={change} source={source.key} />
								<b className="font-semibold">{short(source.value)}</b>
							</>
						)}
					</Label>
				))}
			</Step>
			<Figure
				detail={details.total()}
				className="absolute grid content-center justify-items-center gap-2 bg-surface"
				style={{
					left: at.club.x,
					width: at.club.width,
					top: TITLES + layout.club.y,
					height: layout.club.height,
				}}
			>
				<TeamCrest id={finances.team} name={teamName} className="size-9" />
				<b className="font-semibold text-[14px] leading-none">
					{short(flow.total)}
				</b>
			</Figure>
			<Step title={t("career.finances.step.shared")} left={at.pot.x}>
				{flow.pots.map((pot, i) => (
					<Label
						key={pot.key}
						detail={details.pot(pot)}
						className={cn(
							label,
							"justify-between bg-surface px-2.5",
							pot.key === "club" && "text-muted",
						)}
						style={{
							left: at.pot.x,
							width: at.pot.width,
							...place(layout.pots[i], ({ y, height }) => ({
								top: y,
								height,
							})),
						}}
					>
						{(name) => (
							<>
								<span className="font-semibold">{name}</span>
								<b className="font-semibold">{short(pot.value)}</b>
							</>
						)}
					</Label>
				))}
			</Step>
			<Step title={t("career.finances.step.out")} left={at.use}>
				{flow.uses.map((use, i) => (
					<Label
						key={`${use.pot}-${use.key}`}
						detail={details.use(use)}
						className={cn(label, "ps-[14px]")}
						style={{ left: at.use, ...place(layout.uses[i], beside) }}
					>
						{(name) => (
							<>
								<b
									className={cn(
										"font-semibold",
										use.key === "free" && "text-good",
									)}
								>
									{short(use.value)}
								</b>
								<span className="text-muted">{name}</span>
							</>
						)}
					</Label>
				))}
			</Step>
		</section>
	);
}

const place = (
	band: Band | undefined,
	style: (band: Band) => CSSProperties,
): CSSProperties => (band ? style(band) : {});

/** A titled column of the flow, as a list. */
function Step({
	title,
	left,
	children,
}: {
	title: string;
	left: number;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<>
			<h3
				id={id}
				className="absolute top-0 whitespace-nowrap font-semibold text-[clamp(15px,1.15vw,20px)] leading-none"
				style={{ left }}
			>
				{title}
			</h3>
			<ul
				aria-labelledby={id}
				className="absolute left-0"
				style={{ top: TITLES }}
			>
				{children}
			</ul>
		</>
	);
}

function Label({
	detail,
	className,
	style,
	children,
}: {
	detail: FigureDetail;
	className: string;
	style: CSSProperties;
	children: (name: string) => ReactNode;
}) {
	return (
		<li>
			<Figure detail={detail} className={className} style={style}>
				{children(detail.label)}
			</Figure>
		</li>
	);
}
