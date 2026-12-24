import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import { levelColor, levelFill, levelOf } from "../../level-scale";
import { type CardGroup, type CardItem, sentences } from "./card-groups";
import { type Found, findLit, type Lit, type OnLight } from "./lit";

// Beside the wheel (#2002): what stands out against the average of the post,
// until the wheel lights something, which then has its detail there.

/** More known ones than this are counted, not named. */
const NAMED = 5;
const FADE =
	"transition-opacity duration-[120ms] ease-out starting:opacity-40 motion-reduce:transition-none";

interface SideProps {
	groups: readonly CardGroup[];
	/** «Media de los Mid de LCK»; without it there is nothing to compare with. */
	against: string | undefined;
	/** The person's. */
	name: string;
	lit: Lit | null;
	onLight: OnLight;
	/** How many in each list. */
	listed?: number;
	/** Both lists side by side. */
	wide?: boolean;
	/** Says why when there are no lists. */
	empty?: string | undefined;
}

export function Side({ wide = false, empty, ...props }: SideProps) {
	const found = findLit(props.groups, props.lit);
	if (found && props.lit?.by === "wheel")
		return <Detail {...props} found={found} />;
	if (!props.against)
		return empty ? (
			<p className="text-[14px] text-muted leading-snug">{empty}</p>
		) : null;
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4">
			<div className={cn("grid gap-x-6 gap-y-5", wide && "grid-cols-2")}>
				<List {...props} side="above" />
				<List {...props} side="below" />
			</div>
			<p className="mt-auto flex items-start gap-2 text-[13px] text-muted leading-tight">
				<i aria-hidden="true" className="mt-0.5 h-3 w-[3px] shrink-0 bg-text" />
				{props.against}
			</p>
		</div>
	);
}

const lead = ({ value, mean }: CardItem) =>
	value === null || mean === undefined ? 0 : value - mean;

const SIDES = {
	above: { sign: 1, text: "text-good", fill: "bg-good" },
	below: { sign: -1, text: "text-bad", fill: "bg-bad" },
} as const;

function List({
	groups,
	against,
	onLight,
	side,
	listed = 4,
}: SideProps & { side: keyof typeof SIDES }) {
	const { t } = useTranslation();
	const id = useId();
	const { sign, fill } = SIDES[side];
	const items = groups
		.flatMap((group) => group.items)
		.filter((item) => sign * lead(item) > 0)
		.sort((a, b) => sign * (lead(b) - lead(a)))
		.slice(0, listed);
	return (
		<section aria-labelledby={id} className="grid content-start gap-3">
			<h3
				id={id}
				className="flex items-center gap-2 font-bold text-[15px] leading-none"
			>
				<i aria-hidden="true" className={cn("size-3", fill)} />
				{t(`card.${side}`)}
			</h3>
			{items.length === 0 ? (
				<p className="text-[14px] text-muted leading-none">
					{t("card.nothing")}
				</p>
			) : (
				<ul className="grid">
					{items.map((item) => (
						<Row
							key={item.key}
							item={item}
							against={against}
							fill={fill}
							onLight={onLight}
						/>
					))}
				</ul>
			)}
		</section>
	);
}

function Row({
	item,
	against,
	fill,
	onLight,
}: {
	item: CardItem;
	against: string | undefined;
	fill: string;
	/** Without it the row does nothing. */
	onLight?: OnLight;
}) {
	const { t } = useTranslation();
	return (
		<li
			{...(onLight && {
				onPointerEnter: () => onLight({ key: item.key, by: "list" }),
				onPointerLeave: () => onLight(null),
			})}
			className="group/row grid gap-1.5 py-1.5 text-[14px] leading-none"
		>
			<span className="flex justify-between gap-2">
				<span
					className={cn(
						"leading-[1.15]",
						onLight && "group-hover/row:text-action",
					)}
				>
					{item.full}
				</span>
				<span className="whitespace-nowrap font-bold tabular-nums">
					{item.figure}
					{item.estimated && (
						<>
							<span aria-hidden="true">*</span>
							<span className="sr-only">({t("draft.board.estimated")})</span>
						</>
					)}
				</span>
			</span>
			<Bar value={item.value} mean={item.mean} fill={fill} />
			{against && item.mean !== undefined && (
				<span className="sr-only">
					{t("draft.board.averageValue", {
						name: against,
						value: item.meanFigure ?? item.mean,
					})}
				</span>
			)}
		</li>
	);
}

/** A bar out of 100, with a mark where the average is. */
function Bar({
	value,
	mean,
	fill,
}: {
	value: number | null;
	mean?: number | undefined;
	fill: string;
}) {
	return (
		<span aria-hidden="true" className="relative block h-[5px] bg-line">
			{value !== null && (
				<span
					className={cn("block h-full", fill)}
					style={{ width: `${Math.max(value, 2)}%` }}
				/>
			)}
			{mean !== undefined && (
				<span
					className="absolute -inset-y-[3px] w-[3px] -translate-x-1/2 bg-text"
					style={{ left: `${mean}%` }}
				/>
			)}
		</span>
	);
}

function Detail({
	against,
	name,
	found: { group, item },
}: SideProps & { found: Found }) {
	const { t } = useTranslation();
	const id = useId();
	const value = item ? item.value : group.average;
	const { mean, place } = item ?? group;
	return (
		<section
			key={item?.key ?? group.key}
			aria-labelledby={id}
			className={cn("flex min-h-0 flex-1 flex-col gap-4", FADE)}
		>
			<div className="grid gap-2">
				<h3 id={id} className="font-bold text-[17px] leading-tight">
					{item?.full ?? group.name}
				</h3>
				{item && (
					<p className="text-[14px] text-muted leading-snug">{item.what}</p>
				)}
			</div>
			<div className="grid gap-3">
				{item?.value === null && <Figure>{item.figure}</Figure>}
				{value !== null && (
					<Measure
						label={name}
						value={value}
						figure={item?.figure ?? `${value}`}
						fill={levelFill[levelOf(value)]}
						big
					/>
				)}
				{value !== null && against && mean !== undefined && (
					<Measure
						label={against}
						value={mean}
						figure={item ? item.meanFigure : `${mean}`}
						fill="bg-text"
					/>
				)}
			</div>
			{place && (
				<p className="font-semibold text-[15px] leading-snug">{place}</p>
			)}
			{!item && (
				<ul className="grid">
					{group.items.map((each) => (
						<Row
							key={each.key}
							item={each}
							against={against}
							fill={levelFill[levelOf(each.value ?? 0)]}
						/>
					))}
				</ul>
			)}
			{item && <Notes item={item} />}
			<span className="sr-only">
				{value !== null && t(`draft.board.level.${levelOf(value)}`)}
			</span>
		</section>
	);
}

const Figure = ({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) => (
	<span
		className={cn(
			"whitespace-nowrap font-bold font-display text-[24px] tabular-nums leading-none tracking-[-0.03em]",
			className,
		)}
	>
		{children}
	</span>
);

/** Whose it is, how much and a bar as long. */
function Measure({
	label,
	value,
	figure,
	fill,
	big = false,
}: {
	label: string;
	value: number;
	/** A median has none: only where it falls. */
	figure: string | undefined;
	fill: string;
	big?: boolean;
}) {
	return (
		<div className="grid gap-1.5">
			<span className="flex items-end justify-between gap-2">
				<span className="text-[13px] text-muted leading-tight">{label}</span>
				{big ? (
					<Figure className={levelColor[levelOf(value)]}>{figure}</Figure>
				) : (
					<span className="font-bold text-[15px] tabular-nums leading-none">
						{figure}
					</span>
				)}
			</span>
			<Bar value={value} fill={fill} />
		</div>
	);
}

function Notes({ item: { notes, estimated } }: { item: CardItem }) {
	const { t } = useTranslation();
	const lines = [
		...notes,
		...(estimated
			? [sentences([`* ${t("draft.board.estimated")}: ${estimated}`])]
			: []),
	];
	return (
		<div className="grid gap-2 text-[13px] text-muted leading-snug">
			{lines.map((line) => (
				<p key={line}>{line}</p>
			))}
		</div>
	);
}

/** One note for the whole wheel instead of an asterisk on every wedge. */
export function GuessNote({
	groups,
	brief = false,
}: {
	groups: readonly CardGroup[];
	/** Never names them. */
	brief?: boolean;
}) {
	const { t, i18n } = useTranslation();
	const items = groups.flatMap((group) => group.items);
	const known = items.filter(({ estimated }) => !estimated);
	const guessed = items.length - known.length;
	if (guessed === 0) return null;
	const words = () => {
		if (known.length === 0) return t("card.estimated.all");
		if (brief || known.length > NAMED || guessed < known.length)
			return t("card.estimated.some", { guessed, total: items.length });
		return t("card.estimated.except", {
			list: new Intl.ListFormat(i18n.language).format(
				known.map(({ name }) => name),
			),
		});
	};
	return <>* {words()}</>;
}

/**
 * Where there is no column for the detail: a line under the wheel that keeps
 * its room, with what is lit in it and otherwise the note of the estimates.
 */
export function WheelLine({
	groups,
	lit,
	full = false,
}: {
	groups: readonly CardGroup[];
	lit: Lit | null;
	/** With what it does too, in two lines. */
	full?: boolean;
}) {
	const found = findLit(groups, lit);
	const { name, detail } = found ? lineOf(found, full) : {};
	return (
		<p
			className={cn(
				"overflow-hidden text-[13px] text-muted leading-[17px]",
				full ? "h-[34px]" : "h-[17px] text-center",
			)}
		>
			{found ? (
				<span key={name} className={FADE}>
					<strong className="mr-2 text-text">{name}</strong>
					{detail}
				</span>
			) : (
				<GuessNote groups={groups} brief={!full} />
			)}
		</p>
	);
}

const lineOf = ({ group, item }: Found, full: boolean) => ({
	name: item?.full ?? group.name,
	detail: full && item ? item.what : (item ?? group).place,
});
