import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { useExhibitionSeason } from "../src/renderer/competition/season";
import { useTournamentSession } from "../src/renderer/tournament/tournament-run";
import { hostCore, renderWithCore } from "./season-core";

afterEach(cleanup);

function Exhibition() {
	const { data, restart } = useExhibitionSeason();
	return (
		data && (
			<button type="button" onClick={restart}>
				{data.sessionId}
			</button>
		)
	);
}

function Tournament() {
	const { data, restart } = useTournamentSession();
	return (
		data && (
			<button type="button" onClick={restart}>
				{data}
			</button>
		)
	);
}

test.each([{ Screen: Exhibition }, { Screen: Tournament }])(
	"restarting $Screen.name releases each replaced season",
	async ({ Screen }) => {
		const api = hostCore();
		const { client } = await renderWithCore(<Screen />, api);
		const current = () => Number(screen.getByRole("button").textContent);
		await screen.findByRole("button");
		for (let i = 0; i < 3; i++) {
			const sessionId = current();
			const keys = [
				["core", sessionId, "season.overview", {}],
				["competition", "seenDraws", sessionId],
			];
			if (Screen === Tournament) keys.push(["tournament", "run", sessionId]);
			for (const key of keys) client.setQueryData(key, {});
			fireEvent.click(screen.getByRole("button"));
			await waitFor(() => expect(current()).not.toBe(sessionId));
			expect(api.end).toHaveBeenNthCalledWith(i + 1, sessionId);
			expect(
				await api.query({
					v: CONTRACT_VERSION,
					kind: "season.overview",
					sessionId,
					params: {},
				}),
			).toMatchObject({
				ok: false,
				error: { code: "unknown-session" },
			});
			expect(keys.filter((key) => client.getQueryState(key))).toEqual([]);
		}
		expect(api.end).toHaveBeenCalledTimes(3);
	},
);
