import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { expect, launchApp, test } from "./fixtures";

// Plan 28, #810, with the real core process: the renderer exports a career
// by its id and imports a file, while main's dialogs, stubbed here, give the
// paths. The core answers an export once its copy is written.

type Result = {
	ok: boolean;
	sessionId?: number;
	facts?: { type: string; id?: string }[];
};
declare const riftCore: {
	open(module: string): Promise<Result>;
	send(body: string): Promise<Result>;
};

test("exports a career and imports the file as a new one", async ({
	playwright,
}, testInfo) => {
	const files = testInfo.outputPath("files");
	mkdirSync(files);
	const path = join(files, "Forge 2026.rlcareer");
	const app = await launchApp(
		{ playwright },
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "en-US",
			env: { RIFT_E2E_CORE: "1" },
		},
	);
	try {
		const page = await app.firstWindow();
		await expect(
			page.getByRole("navigation", { name: "Main menu" }),
		).toBeVisible();
		const opened = await app.evaluate(() => riftCore.open("career"));
		const created = await app.evaluate(
			(_, body) => riftCore.send(body),
			JSON.stringify({
				v: CONTRACT_VERSION,
				sessionId: opened.sessionId,
				kind: "career.create",
				expectedPosition: 0,
				payload: {
					team: "forge",
					content: "fictional",
					seed: 5,
					name: "Forge 2026",
					ironman: true,
				},
			}),
		);
		const id = created.facts?.find(({ type }) => type === "career.created")?.id;
		expect(id).toBeDefined();
		await app.evaluate(({ dialog }, path) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
			dialog.showOpenDialog = async () => ({
				canceled: false,
				filePaths: [path],
			});
		}, path);

		expect(
			await page.evaluate(
				(id) => window.riftlegends.careers.export(id),
				id as string,
			),
		).toEqual({ ok: true, canceled: false });
		expect(existsSync(path)).toBe(true);
		expect(
			await page.evaluate(() => window.riftlegends.careers.import()),
		).toEqual({ ok: true, canceled: false, id: expect.any(String) });

		const listed = await page.evaluate(() => window.riftlegends.careers.list());
		expect(
			listed.ok &&
				listed.careers
					.map((career) =>
						career.status === "damaged"
							? ""
							: `${career.name} ${career.ironman}`,
					)
					.sort(),
		).toEqual(["Forge 2026 (2) true", "Forge 2026 true"]);
	} finally {
		await app.close();
	}
});
