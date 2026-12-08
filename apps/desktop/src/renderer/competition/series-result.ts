// One winner marker for every series card (#487): bracket, Swiss and
// calendar. The winner's row keeps the full text colour in bold and its score
// in the action colour, with no bar on its edge (#871); the loser's row and
// score are dimmed. Screen readers read the result from the series label.

export type SeriesResult = "won" | "lost" | undefined;

export function resultStyle(result: SeriesResult) {
	if (result === "won")
		return {
			row: "font-semibold text-text",
			score: "text-action",
		};
	if (result === "lost")
		return { row: "text-muted/75", score: "text-muted/75" };
	return { row: "", score: "" };
}

/** A team's result in a series: no winner yet gives none; otherwise the winner won and any other slot lost. */
export function resultOf(
	winner: string | null | undefined,
	team: string | null | undefined,
): SeriesResult {
	if (winner === null || winner === undefined) return undefined;
	return team === winner ? "won" : "lost";
}
