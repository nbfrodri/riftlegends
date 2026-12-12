import type { EstimatedTrait, PlayerAttribute } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useTranslation } from "react-i18next";
import {
	PolarAngleAxis,
	PolarGrid,
	PolarRadiusAxis,
	Radar,
	RadarChart,
} from "recharts";
import {
	ATTRIBUTE_AREAS,
	type AttributeArea,
	areaAverage,
} from "./attribute-areas";

// The attribute radar (#858): one axis per area of the player card, each the
// average of its attributes, and optionally a second player on top. The
// drawing is hidden from screen readers; a list reads each axis instead.

export interface RadarPlayer {
	handle: string;
	attributes: Readonly<Record<PlayerAttribute, number>>;
	estimated?: readonly EstimatedTrait[] | undefined;
}

interface Axis {
	area: AttributeArea;
	keys: readonly PlayerAttribute[];
	player: number;
	compare: number | undefined;
}

/** The player's series and the compared one's, by token. */
const SERIES = {
	player: { stroke: "var(--color-action)", swatch: "bg-action" },
	compare: { stroke: "var(--color-warn)", swatch: "bg-warn" },
} as const;

const estimatedIn = (who: RadarPlayer, keys: readonly PlayerAttribute[]) =>
	keys.filter((key) => who.estimated?.includes(key));

export function AttributeRadar({
	player,
	compare,
	size,
}: {
	player: RadarPlayer;
	compare?: RadarPlayer | undefined;
	/** Width and height in px; without it, the chart fills its box. */
	size?: number;
}) {
	const { t, i18n } = useTranslation();
	const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });
	const names = (keys: readonly PlayerAttribute[]) =>
		list.format(keys.map((key) => t(`draft.board.attr.${key}`)));
	const axes: Axis[] = ATTRIBUTE_AREAS.map(([area, keys]) => ({
		area,
		keys,
		player: areaAverage(player.attributes, keys),
		compare: compare && areaAverage(compare.attributes, keys),
	}));
	const players = compare ? [player, compare] : [player];

	/** What the screen reader hears for one axis. */
	const reading = (axis: Axis) => {
		const values = players.map((who, index) => {
			const value = index === 0 ? axis.player : axis.compare;
			const guessed = estimatedIn(who, axis.keys).length > 0;
			const note = t("playerRadar.includesEstimated");
			if (!compare) return guessed ? `${value}, ${note}` : `${value}`;
			return `${who.handle} ${value}${guessed ? ` (${note})` : ""}`;
		});
		return `${t(`draft.board.area.${axis.area}`)}: ${values.join(", ")}`;
	};

	/**
	 * The axis tooltip: what it averages and which values are estimated, said
	 * once for players who share the same estimates.
	 */
	const help = (axis: Axis) => {
		const shared = new Map<
			string,
			{ keys: PlayerAttribute[]; who: string[] }
		>();
		for (const who of players) {
			const guessed = estimatedIn(who, axis.keys);
			if (guessed.length === 0) continue;
			const entry = shared.get(guessed.join()) ?? { keys: guessed, who: [] };
			entry.who.push(who.handle);
			shared.set(guessed.join(), entry);
		}
		return [
			t("playerRadar.average", { list: names(axis.keys) }),
			...[...shared.values()].map(({ keys, who }) =>
				keys.length === axis.keys.length
					? t("playerRadar.allEstimated", { handles: list.format(who) })
					: t("playerRadar.estimatedFor", {
							handles: list.format(who),
							list: names(keys),
						}),
			),
		].join(" ");
	};

	return (
		<div className="flex h-full min-h-0 flex-col">
			{compare && (
				<ul
					aria-label={t("playerRadar.legend")}
					className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[clamp(13px,2vh,17px)]"
				>
					{(["player", "compare"] as const).map((series, index) => (
						<li key={series} className="inline-flex items-center gap-2">
							<span
								aria-hidden="true"
								className={`size-2.5 shrink-0 ${SERIES[series].swatch}`}
							/>
							{players[index]?.handle}
						</li>
					))}
				</ul>
			)}
			<div
				data-slot="radar-chart"
				aria-hidden="true"
				className="min-h-0 flex-1"
			>
				<RadarChart
					{...(size
						? { width: size, height: size }
						: { responsive: true, style: { width: "100%", height: "100%" } })}
					data={axes}
					outerRadius="66%"
					accessibilityLayer={false}
				>
					<PolarGrid stroke="var(--color-line)" />
					<PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
					<PolarAngleAxis
						dataKey="area"
						tick={({ x, y, textAnchor, index, payload }) => {
							const axis = axes[index];
							if (!axis) return null;
							// Labels above the centre sit over their point; below it, under.
							const sin = Math.sin(((payload.coordinate ?? 0) * Math.PI) / 180);
							const dy = sin > 0.5 ? "-1.6em" : sin < -0.5 ? "0.9em" : "-0.3em";
							return (
								<Tooltip
									heading={t(`draft.board.area.${axis.area}`)}
									content={help(axis)}
								>
									<text
										data-slot="radar-axis"
										// The gaps between its two lines open the tooltip too.
										pointerEvents="bounding-box"
										x={x}
										y={y}
										textAnchor={textAnchor}
										className="fill-muted text-[clamp(12px,1.8vh,16px)]"
									>
										<tspan x={x} dy={dy}>
											{t(`draft.board.area.${axis.area}`)}
										</tspan>
										<tspan x={x} dy="1.25em" className="fill-action font-bold">
											{axis.player}
										</tspan>
										{axis.compare !== undefined && (
											<tspan dx="0.5em" className="fill-warn font-bold">
												{axis.compare}
											</tspan>
										)}
									</text>
								</Tooltip>
							);
						}}
					/>
					<Radar
						dataKey="player"
						stroke={SERIES.player.stroke}
						fill={SERIES.player.stroke}
						fillOpacity={0.3}
						isAnimationActive={false}
					/>
					{compare && (
						<Radar
							dataKey="compare"
							stroke={SERIES.compare.stroke}
							fill={SERIES.compare.stroke}
							fillOpacity={0.2}
							isAnimationActive={false}
						/>
					)}
				</RadarChart>
			</div>
			<ul
				className="sr-only"
				aria-label={t("playerRadar.label", {
					handles: list.format(players.map((who) => who.handle)),
				})}
			>
				{axes.map((axis) => (
					<li key={axis.area}>{reading(axis)}</li>
				))}
			</ul>
		</div>
	);
}
