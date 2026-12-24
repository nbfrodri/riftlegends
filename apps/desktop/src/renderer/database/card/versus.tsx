import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { storedSetting } from "../../settings/stored-setting";
import type { CardGroup, CardItem } from "./card-groups";
import type { Chart } from "./chart";
import type { Lit } from "./lit";
import { WheelLine } from "./notes";
import { Wheel } from "./wheel";
import { WheelReading } from "./wheel-reading";

// What goes between the two portraits (#2002): bars or the wheel, as the user
// likes, and everything else of both, side by side.

export type Middle = "bars" | "wheel";

/** Kept from one card to the next. */
export const middleSetting = storedSetting<Middle>(
	"riftlegends.cardCompare",
	(value) => (value === "bars" || value === "wheel" ? value : null),
	"bars",
);

/** The stats that tell the most about two players. */
const KEY_STATS = ["gd15", "cspm", "dpm", "kda", "killParticipation", "vspm"];

interface VersusProps {
	chart: Chart;
	middle: Middle;
	names: readonly [string, string];
	/** The levels or what they do, for the hub. */
	hub: ReactNode;
}

export function Versus({ chart, middle, names, hub }: VersusProps) {
	const [lit, setLit] = useState<Lit | null>(null);
	const { groups, instead, pickers, note, kind } = chart;
	const wheel = middle === "wheel" && !instead;
	return (
		<>
			{instead ? (
				<div className="grid min-h-0 flex-1 place-items-center">{instead}</div>
			) : wheel ? (
				<div className="min-h-0 flex-1">
					<Wheel
						{...chart}
						mode="versus"
						names={names}
						hub={hub}
						lit={lit}
						onLight={setLit}
					/>
				</div>
			) : (
				<>
					<Bars groups={groups} names={names} stats={kind === "stats"} />
					<WheelReading {...chart} names={names} />
				</>
			)}
			{(wheel || pickers || note) && (
				<div className="flex h-[34px] shrink-0 items-center gap-4">
					{pickers && (
						<div className="min-w-[190px] max-w-[290px] shrink-0 *:flex-nowrap">
							{pickers}
						</div>
					)}
					<div className="min-w-0 flex-1">
						{wheel && (lit || !note) ? (
							<WheelLine groups={groups} names={names} lit={lit} full />
						) : (
							<p className="text-[13px] text-muted leading-[17px]">{note}</p>
						)}
					</div>
				</div>
			)}
		</>
	);
}

function Bars({
	groups,
	names,
	stats,
}: {
	groups: readonly CardGroup[];
	names: readonly [string, string];
	stats: boolean;
}) {
	const { t } = useTranslation();
	const items = groups.flatMap((group) => group.items);
	return (
		<ul
			aria-label={t("card.compare.bars")}
			className="flex min-h-0 flex-1 flex-col justify-evenly"
		>
			{stats
				? KEY_STATS.flatMap((key) =>
						items.filter((item) => item.key === key),
					).map((item) => (
						<Mirror
							key={item.key}
							names={names}
							name={item.name}
							full={item.full}
							help={item.what}
							values={[item.value, item.other]}
							figures={[item.figure, item.otherFigure ?? "—"]}
							wide
						/>
					))
				: groups.map((group) => (
						<Mirror
							key={group.key}
							names={names}
							name={group.name}
							full={group.name}
							items={group.items}
							values={[group.average, group.otherAverage]}
							figures={[
								`${group.average ?? "—"}`,
								`${group.otherAverage ?? "—"}`,
							]}
						/>
					))}
		</ul>
	);
}

interface MirrorProps {
	names: readonly [string, string];
	name: string;
	full: string;
	help?: string;
	/** Behind an average, for its tooltip. */
	items?: readonly CardItem[];
	values: readonly [number | null, number | null | undefined];
	figures: readonly [string, string];
	/** Room for figures with units. */
	wide?: boolean;
}

/** Two bars that grow away from the name; the longest one is the bright one. */
function Mirror({
	names,
	name,
	full,
	help,
	items = [],
	values,
	figures,
	wide = false,
}: MirrorProps) {
	const own = values[0] ?? 0;
	const other = values[1] ?? 0;
	const room = wide ? "w-[68px]" : "w-7";
	return (
		<Tooltip
			focusable
			heading={full}
			content={help}
			extra={items.length > 0 && <Behind items={items} />}
		>
			<li
				aria-label={`${full}: ${names[0]} ${figures[0]}, ${names[1]} ${figures[1]}`}
				className="flex items-center gap-3 text-[14px]"
			>
				<Figure wins={own >= other} className={cn(room, "text-right")}>
					{figures[0]}
				</Figure>
				<Bar value={own} wins={own >= other} className="justify-end" />
				<span className="w-[100px] text-center font-semibold">{name}</span>
				<Bar value={other} wins={other >= own} />
				<Figure wins={other >= own} className={room}>
					{figures[1]}
				</Figure>
			</li>
		</Tooltip>
	);
}

/** Brighter, not only bluer: colour is never alone. */
const Bar = ({
	value,
	wins,
	className,
}: {
	value: number;
	wins: boolean;
	className?: string;
}) => (
	<span className={cn("flex h-[14px] flex-1 bg-line/40", className)}>
		<span
			className={cn("block h-full", wins ? "bg-action" : "bg-muted/55")}
			style={{ width: `${value}%` }}
		/>
	</span>
);

const Figure = ({
	wins,
	className,
	children,
}: {
	wins: boolean;
	className: string;
	children: ReactNode;
}) => (
	<span
		className={cn(
			"shrink-0 whitespace-nowrap text-[18px] tabular-nums",
			wins ? "font-bold" : "text-muted",
			className,
		)}
	>
		{children}
	</span>
);

/** The attributes of an area, both figures of each. */
function Behind({ items }: { items: readonly CardItem[] }) {
	const { t } = useTranslation();
	const guesses = items.some((item) => item.estimated ?? item.otherEstimated);
	return (
		<>
			<span className="mt-1 grid grid-cols-[auto_auto_auto] gap-x-4 gap-y-1">
				{items.map(({ value, other, ...item }) => (
					<span key={item.key} className="contents">
						<span className={cn((value ?? 0) > (other ?? 0) && "font-bold")}>
							{item.figure}
							{item.estimated && "*"}
						</span>
						<span>{item.full}</span>
						<span className={cn((other ?? 0) > (value ?? 0) && "font-bold")}>
							{item.otherFigure}
							{item.otherEstimated && "*"}
						</span>
					</span>
				))}
			</span>
			{guesses && (
				<span className="mt-1.5 block">* {t("draft.board.estimated")}</span>
			)}
		</>
	);
}

/** Something of both, with its name between them. */
export const VersusRow = ({
	label,
	own,
	other,
}: {
	label: string;
	own: ReactNode;
	other: ReactNode;
}) => (
	<div className="grid grid-cols-[1fr_124px_1fr] items-center gap-3">
		<div className="flex justify-end">{own}</div>
		<span className="text-center text-[14px] text-muted leading-tight">
			{label}
		</span>
		<div className="flex justify-start">{other}</div>
	</div>
);
