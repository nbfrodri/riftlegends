import { type ChildProcess, spawn, spawnSync } from "node:child_process";

// Local Linux runs open their windows on the user's desktop, which takes the
// focus from whatever they are typing in (#1129). When Xvfb is installed the
// run moves to a virtual display, as on CI. RIFT_E2E_SHOW=1 shows the windows.

/** Whether this run should use a virtual display. */
export function wantsVirtualDisplay(
	env: NodeJS.ProcessEnv,
	platform: NodeJS.Platform,
	hasXvfb: boolean,
): boolean {
	return platform === "linux" && hasXvfb && !env.CI && !env.RIFT_E2E_SHOW;
}

/**
 * The app's environment on `display`: an X11 session with no Wayland and no
 * desktop, as on CI, so the app does not apply the tiling desktop rules.
 */
export function onDisplay(
	env: NodeJS.ProcessEnv,
	display: string,
): NodeJS.ProcessEnv {
	const {
		WAYLAND_DISPLAY: _wayland,
		XDG_CURRENT_DESKTOP: _desktop,
		XDG_SESSION_DESKTOP: _session,
		...rest
	} = env;
	return { ...rest, DISPLAY: display, XDG_SESSION_TYPE: "x11" };
}

/** Variable that hands the virtual display from the global setup to the tests. */
export const VIRTUAL_DISPLAY = "RIFT_E2E_DISPLAY";

function hasXvfb(): boolean {
	return spawnSync("Xvfb", ["-help"], { stdio: "ignore" }).error === undefined;
}

/** Starts Xvfb and resolves with its display, such as ":1". */
function startXvfb(): Promise<{ server: ChildProcess; display: string }> {
	return new Promise((resolve, reject) => {
		// -displayfd writes the free display number it picked to stdout.
		const server = spawn(
			"Xvfb",
			["-displayfd", "1", "-screen", "0", "1920x1080x24", "-nolisten", "tcp"],
			{ stdio: ["ignore", "pipe", "ignore"] },
		);
		server.once("error", reject);
		server.once("exit", (code) => reject(new Error(`Xvfb exited (${code})`)));
		server.stdout?.once("data", (data: Buffer) =>
			resolve({ server, display: `:${data.toString().trim()}` }),
		);
	});
}

export default async function globalSetup() {
	if (!wantsVirtualDisplay(process.env, process.platform, hasXvfb())) return;
	const { server, display } = await startXvfb();
	process.env[VIRTUAL_DISPLAY] = display;
	return () => {
		server.kill();
	};
}
