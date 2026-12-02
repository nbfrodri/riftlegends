import { readFile } from "node:fs/promises";
import { expect, launchApp, test } from "./fixtures";

// #849: a GPU process that fails while starting is replaced by another one,
// but on a cold CI runner it lasts seconds and dies with the window already
// open; once in a while that window stops painting. Chromium logs the failure.
test("the GPU process starts at the first try", async ({
	playwright,
}, testInfo) => {
	const log = testInfo.outputPath("chromium.log");
	const app = await launchApp(
		{ playwright },
		{
			profileDir: testInfo.outputPath("profile"),
			systemLocale: "en-US",
			env: { ELECTRON_ENABLE_LOGGING: "file", ELECTRON_LOG_FILE: log },
		},
	);
	try {
		const page = await app.firstWindow();
		await page.evaluate(
			() => new Promise((done) => requestAnimationFrame(done)),
		);
		// Resolves once a GPU process has finished starting.
		await app.evaluate(({ app }) => app.getGPUInfo("complete"));
		expect(await readFile(log, "utf8")).not.toContain(
			"Exiting GPU process due to errors during initialization",
		);
	} finally {
		await app.close();
	}
});
