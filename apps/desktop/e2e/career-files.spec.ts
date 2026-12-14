import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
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

test("«Cargar» exports a career and imports it back into the list", async ({
	playwright,
}, testInfo) => {
	const files = testInfo.outputPath("files");
	mkdirSync(files);
	const path = join(files, "E2E career.rlcareer");
	const profileDir = testInfo.outputPath("profile");
	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale: "en-US", env: { RIFT_E2E_CORE: "1" } },
	);
	try {
		const page = await app.firstWindow();
		const menu = page.getByRole("navigation", { name: "Main menu" });
		const career = menu.getByRole("region", { name: "Career" });
		await career.getByRole("button", { name: "New" }).click();
		await page.getByRole("button", { name: "Next" }).click();
		await page.getByRole("textbox", { name: "Name" }).fill("E2E career");
		await enterCareer(app, () =>
			page.getByRole("button", { name: "Start" }).click(),
		);
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		await page.getByRole("button", { name: "Main menu" }).click();
		await career.getByRole("button", { name: "Load" }).click();
		const list = page.getByRole("list", { name: "Saved careers" });
		const row = list.getByRole("listitem", {
			name: "E2E career",
			exact: true,
		});

		await app.evaluate(({ dialog }, path) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
			dialog.showOpenDialog = async () => ({
				canceled: false,
				filePaths: [path],
			});
		}, path);
		await row.getByRole("button", { name: "Export" }).click();
		await expect.poll(() => existsSync(path)).toBe(true);
		// The imported career opens at once (#1490).
		await enterCareer(app, () =>
			page.getByRole("button", { name: "Import" }).click(),
		);
		await expect(
			page.getByRole("heading", { name: "Home", level: 1 }),
		).toBeVisible();
		await page.getByRole("button", { name: "Main menu" }).click();
		await career.getByRole("button", { name: "Load" }).click();
		await expect(
			list.getByRole("listitem", { name: "E2E career (2)" }),
		).toBeVisible();
		await expect(list.getByRole("listitem")).toHaveCount(2);

		// A copy inside the careers folder could take a career's place.
		await app.evaluate(
			({ dialog }, path) => {
				dialog.showSaveDialog = async () => ({
					canceled: false,
					filePath: path,
				});
			},
			join(profileDir, "careers", "E2E career.rlcareer"),
		);
		await row.getByRole("button", { name: "Export" }).click();
		await expect(row.getByRole("alert")).toHaveText(
			"The career could not be exported. A career cannot be exported into the careers folder. Choose another folder.",
		);
		await expect(page.getByRole("alert")).toHaveCount(1);
	} finally {
		await app.close();
	}
});
