import { spawn } from "node:child_process";
import electronPath from "electron";
import { baseEnv, expect, test } from "./fixtures";

// Plan 28, L5: a second copy of the game with the same profile does not
// start; the first one stays open (and comes to the front).

test("a second instance exits at once and the first one stays open", async ({
	appWindow,
}, testInfo) => {
	await expect(appWindow.getByRole("main")).toBeAttached();
	const second = spawn(
		electronPath as unknown as string,
		[".", `--user-data-dir=${testInfo.outputPath("profile")}`],
		{
			env: {
				...baseEnv,
				RIFT_E2E_CONTENT: "fictional",
				RIFT_E2E_OFFLINE: "1",
			},
			stdio: "ignore",
		},
	);
	const code = await new Promise<number | null>((resolve, reject) => {
		const timer = setTimeout(() => {
			second.kill();
			reject(new Error("The second instance did not exit"));
		}, 15_000);
		second.once("exit", (exitCode) => {
			clearTimeout(timer);
			resolve(exitCode);
		});
	});
	expect(code).toBe(0);
	await expect(appWindow.getByRole("main")).toBeAttached();
});
