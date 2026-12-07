import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication } from "@playwright/test";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { expect, launchApp, test } from "./fixtures";

// Plan 28, G3 (#811), with the real core process: a core killed in the middle
// of a command reopens the career at its last COMMIT, and quitting the app
// closes the career files cleanly, without their WAL.

type Result = {
	ok: boolean;
	position?: number;
	sessionId?: number;
	facts?: { type: string; id?: string }[];
	view?: { day: number };
	error?: { code: string };
};
type Bridge = {
	open(module: string): Promise<Result>;
	send(body: string): Promise<Result>;
	query(body: string): Promise<Result>;
};
declare const riftCore: Bridge;

const corePid = (app: ElectronApplication) =>
	app.evaluate(
		({ app }) =>
			app.getAppMetrics().find((p) => p.name === "Rift Legends core")?.pid,
	);

/** A career session through main's bridge, which tracks its position. */
async function careerSession(app: ElectronApplication) {
	const opened = await app.evaluate(() => riftCore.open("career"));
	// A failed open must show its error, not an undefined session id (#1124).
	expect(opened.ok, `open: ${JSON.stringify(opened)}`).toBe(true);
	const sessionId = opened.sessionId as number;
	let position = 0;
	const body = (message: object) =>
		JSON.stringify({ v: CONTRACT_VERSION, sessionId, ...message });
	const send = async (kind: string, payload: object) => {
		const result = await app.evaluate(
			(_, body) => riftCore.send(body),
			body({ kind, expectedPosition: position, payload }),
		);
		if (result.ok) position = result.position as number;
		return result;
	};
	const day = async () =>
		(
			await app.evaluate(
				(_, body) => riftCore.query(body),
				body({ kind: "season.overview", params: {} }),
			)
		).view?.day as number;
	return { send, day, position: () => position };
}

test("a career outlives a killed core and closes cleanly with the app", async ({
	playwright,
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
	);
	let id: string | undefined;
	try {
		await expect(
			(await app.firstWindow()).getByRole("navigation", { name: "Main menu" }),
		).toBeVisible();
		const game = await careerSession(app);
		const created = await game.send("career.create", {
			team: "forge",
			content: "fictional",
			seed: 5,
			name: "Forge 2026",
			ironman: false,
		});
		expect(created.ok, `career.create: ${JSON.stringify(created)}`).toBe(true);
		id = created.facts?.find(({ type }) => type === "career.created")?.id;
		expect(id).toBeDefined();
		await game.send("season.playDay", { day: await game.day() });
		const saved = game.position();

		// The core dies while it plays the next day.
		const pid = await corePid(app);
		const inProgress = game.send("season.playDay", { day: await game.day() });
		process.kill(pid as number, "SIGKILL");
		const answer = await inProgress;
		await expect.poll(() => corePid(app)).not.toBe(pid);

		const reopened = await careerSession(app);
		const loaded = await reopened.send("career.load", { id });
		expect(loaded).toMatchObject({ ok: true, facts: [] });
		// Either the day was committed before the kill or nothing of it was.
		if (answer.ok) expect(loaded.position).toBe(answer.position);
		else expect(loaded.position).toBeGreaterThanOrEqual(saved);
		expect(await reopened.day()).toEqual(expect.any(Number));
	} finally {
		await app.close();
	}
	expect(readdirSync(join(profileDir, "careers"))).toEqual([`${id}.sqlite`]);
});
