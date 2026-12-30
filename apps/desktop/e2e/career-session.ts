import type { ElectronApplication } from "@playwright/test";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect } from "./fixtures";

declare const riftCore: CoreBridge;

type Answer = {
	ok: boolean;
	position?: number;
	sessionId?: number;
	facts?: { type: string; id?: string; series?: string }[];
	view?: unknown;
};

/** A career session through main's bridge, which tracks its position. */
export async function careerSession(app: ElectronApplication) {
	const opened = (await app.evaluate(() => riftCore.open("career"))) as Answer;
	expect(opened.ok, `open: ${JSON.stringify(opened)}`).toBe(true);
	let position = 0;
	const body = (message: object) =>
		JSON.stringify({
			v: CONTRACT_VERSION,
			sessionId: opened.sessionId,
			...message,
		});
	const send = async (kind: string, payload: object) => {
		const answer = (await app.evaluate(
			(_, body) => riftCore.send(body),
			body({ kind, expectedPosition: position, payload }),
		)) as Answer;
		expect(answer.ok, `${kind}: ${JSON.stringify(answer)}`).toBe(true);
		position = answer.position as number;
		return answer.facts ?? [];
	};
	const query = async <V>(kind: string) =>
		(
			(await app.evaluate(
				(_, body) => riftCore.query(body),
				body({ kind, params: {} }),
			)) as Answer
		).view as V;
	const end = async () => {
		if (opened.sessionId === undefined) throw new Error("no career session");
		const answer = await app.evaluate(
			(_, id) => riftCore.end(id),
			opened.sessionId,
		);
		expect(answer).toMatchObject({ ok: true });
	};
	return { send, query, end };
}
