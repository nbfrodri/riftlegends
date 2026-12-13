import type { Side } from "@rift-legends/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { scoreText } from "../series-order";
import type { SeriesRules } from "./session-facts";

const NEEDED = { bo1: 1, bo3: 2, bo5: 3 } as const;
const BEST_OF = { bo1: 1, bo3: 3, bo5: 5 } as const;

const FILL = {
	blue: "bg-side-blue",
	red: "bg-side-red",
	neutral: "bg-text",
} as const;

export interface SeriesWinsTeam {
	name: string;
	wins: number;
	/** The team's map side; none before the sides of the next game are chosen. */
	side: Side | null;
}

function Lane({
	team,
	needed,
	leftLane,
}: {
	team: SeriesWinsTeam;
	needed: number;
	leftLane: boolean;
}) {
	const fill = FILL[team.side ?? "neutral"];
	return (
		<span
			data-wins={team.name}
			aria-hidden="true"
			className="flex gap-0.5 overflow-hidden rounded-full bg-canvas p-0.75"
		>
			{Array.from({ length: needed }, (_, index) => {
				const won = (leftLane ? needed - 1 - index : index) < team.wins;
				return (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: the segments are fixed slots.
						key={index}
						data-segment
						data-won={won || undefined}
						className={`h-2.75 w-4.5 -skew-x-19 ${won ? fill : "bg-line"}`}
					/>
				);
			})}
		</span>
	);
}

/**
 * The series score as two opposed segmented lanes (#986): each team gets as
 * many segments as the wins it needs, filled from the centre outwards with its
 * side colour, with the digits between them, «1 – 0» (#1499). The final result
 * also shows the team crests.
 */
export function SeriesWins({
	format,
	left,
	right,
	resultCrests,
}: {
	format: SeriesRules["format"];
	left: SeriesWinsTeam;
	right: SeriesWinsTeam;
	resultCrests?: { left: ReactNode; right: ReactNode };
}) {
	const { t } = useTranslation();
	return (
		<span
			role="img"
			className="inline-flex items-center gap-3.5"
			aria-label={t("draft.score.wins", {
				left: left.name,
				leftWins: left.wins,
				rightWins: right.wins,
				right: right.name,
				bestOf: BEST_OF[format],
			})}
		>
			{resultCrests?.left}
			<Lane team={left} needed={NEEDED[format]} leftLane />
			<strong
				aria-hidden="true"
				className={`whitespace-nowrap font-display tabular-nums ${resultCrests ? "text-[28px]" : "text-[clamp(18px,1.3vw,26px)] leading-none"}`}
			>
				{scoreText(left.wins, right.wins)}
			</strong>
			<Lane team={right} needed={NEEDED[format]} leftLane={false} />
			{resultCrests?.right}
		</span>
	);
}
