import type { Side } from "@rift-legends/contracts";
import { useTranslation } from "react-i18next";
import type { SeriesRules } from "./session-facts";

const NEEDED = { bo1: 1, bo3: 2, bo5: 3 } as const;
const BEST_OF = { bo1: 1, bo3: 3, bo5: 5 } as const;

const FILL = {
	blue: "border-side-blue bg-side-blue",
	red: "border-side-red bg-side-red",
	neutral: "border-text bg-text",
} as const;

export interface SeriesWinsTeam {
	name: string;
	wins: number;
	/** The team's map side; none before the sides of the next game are chosen. */
	side: Side | null;
}

/** One team's boxes: as many as the wins it needs, the won ones filled. */
function Boxes({
	team,
	needed,
	mirrored,
}: {
	team: SeriesWinsTeam;
	needed: number;
	mirrored: boolean;
}) {
	const fill = FILL[team.side ?? "neutral"];
	return (
		<span
			data-wins={team.name}
			className={`flex gap-1.5 ${mirrored ? "flex-row-reverse" : ""}`}
		>
			{Array.from({ length: needed }, (_, index) => {
				const won = index < team.wins;
				return (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: the boxes are fixed slots.
						key={index}
						data-box
						data-won={won || undefined}
						className={`size-4 rounded-[2px] border ${won ? fill : "border-line"}`}
					/>
				);
			})}
		</span>
	);
}

/**
 * The series score as on LoL broadcasts (#873): no number, as many boxes per
 * team as the wins it needs, filled from the centre with its side colour.
 * Screen readers hear the score in words.
 */
export function SeriesWins({
	format,
	left,
	right,
}: {
	format: SeriesRules["format"];
	left: SeriesWinsTeam;
	right: SeriesWinsTeam;
}) {
	const { t } = useTranslation();
	return (
		<span className="inline-flex items-center">
			<span className="sr-only">
				{t("draft.score.wins", {
					left: left.name,
					leftWins: left.wins,
					right: right.name,
					rightWins: right.wins,
					bestOf: BEST_OF[format],
				})}
			</span>
			<span
				data-wins-boxes
				aria-hidden="true"
				className="flex items-center gap-4"
			>
				<Boxes team={left} needed={NEEDED[format]} mirrored />
				<Boxes team={right} needed={NEEDED[format]} mirrored={false} />
			</span>
		</span>
	);
}
