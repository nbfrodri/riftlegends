import type { DraftView } from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";

declare const riftCore: CoreBridge;

// Until the entire draft is playable here, let the coach draft for both sides
// on the real bridge and play the user's own turns with the first legal move.
// The renderer then starts at the game plan screen.
export function prepareDraft() {
	const { send, query } = riftCore;
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
	const draft = async (body: string) => {
		const start = JSON.parse(body);
		start.payload.ai = [null, "coach"];
		start.payload.seed = 7;
		const human = start.payload.teams[0];
		let result = await send(JSON.stringify(start));
		while (result.ok && "facts" in result) {
			const read = (await query(
				JSON.stringify({
					v: start.v,
					sessionId: start.sessionId,
					kind: "draft.view",
					params: {},
				}),
			)) as unknown as {
				ok: boolean;
				view: DraftView;
			};
			if (!read.ok) break;
			const view = read.view;
			if (view.phase === "result") return result;
			const turn = view.turn;
			let kind = "draft.ai";
			let payload: object = {};
			if (turn && turn.team === human) {
				if (turn.action === "side") {
					kind = "side.choose";
					payload = { team: human, choice: "blue" };
				} else if (turn.action === "ban") {
					kind = "draft.ban";
					payload = { team: human, champion: null };
				} else if (turn.action === "pick") {
					kind = "draft.pick";
					const free = view.availability.find((a) => a.status === "free");
					payload = { team: human, champion: free?.champion };
				} else {
					const picks = (view.blue.team === human ? view.blue : view.red).picks;
					const roles = ["top", "jungle", "mid", "bot", "support"];
					kind = "draft.roles";
					payload = {
						team: human,
						roles: Object.fromEntries(roles.map((r, i) => [r, picks[i]])),
					};
				}
			}
			result = await send(
				JSON.stringify({
					v: start.v,
					sessionId: start.sessionId,
					expectedPosition: result.position,
					kind,
					payload,
				}),
			);
		}
		throw new Error(JSON.stringify(result));
	};
	// Intermediate draft facts invalidate draft.view. Hold that read until
	// the seeded draft is complete so the UI starts at the match boundary.
	riftCore.send = async (body) => {
		riftCore.send = send;
		const seeded = draft(body);
		riftCore.query = async (request) => {
			await seeded;
			return query(request);
		};
		try {
			return await seeded;
		} finally {
			riftCore.query = query;
		}
	};
}
