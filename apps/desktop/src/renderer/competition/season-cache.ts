import type { QueryClient } from "@tanstack/react-query";

/** Draw ceremonies seen in this session survive navigation. No fact records them. */
export const seenDrawsKey = (sessionId: number) => [
	"competition",
	"seenDraws",
	sessionId,
];

export function dropSeasonQueries(client: QueryClient, sessionId: number) {
	client.removeQueries({ queryKey: ["core", sessionId] });
	client.removeQueries({ queryKey: seenDrawsKey(sessionId) });
}
