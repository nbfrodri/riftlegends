import { type ChartMark, GoldChart } from "../match/gold-chart";
import type { GameResult } from "./result-data";
import { teamName, useSeriesOptions } from "./session";

/** The gold lead of a finished game, whole (#1082); nothing without its minutes. */
export function ResultChart(props: {
	game: GameResult;
	marks?: readonly ChartMark[];
	className: string;
}) {
	const options = useSeriesOptions();
	const { game, marks, className } = props;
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
			marks={marks}
			className={className}
		/>
	);
}
