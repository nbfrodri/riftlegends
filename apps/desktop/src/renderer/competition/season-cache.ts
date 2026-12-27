import type { QueryClient } from "@tanstack/react-query";

/** Draw ceremonies seen in this session survive navigation. No fact records them. */
export const seenDrawsKey = (sessionId: number) => [
	"competition",
	"seenDraws",
	sessionId,
];

/** What of the market the last run stopped at or left behind (plan 17, P8). */
export const seenStopsKey = (sessionId: number) => [
	"competition",
	"seenStops",
	sessionId,
];

export function dropSeasonQueries(client: QueryClient, sessionId: number) {
	client.removeQueries({ queryKey: ["core", sessionId] });
	client.removeQueries({ queryKey: seenDrawsKey(sessionId) });
	client.removeQueries({ queryKey: seenStopsKey(sessionId) });
}
