import { spawn } from "node:child_process";
import { expect, test } from "./fixtures";

// Temporary (#2053): who moves the hover away. IGNORE=1 makes the window
// ignore the OS pointer.
test.use({ appEnv: { RIFT_E2E_CONTENT: "fictional" } });

/** Moves the real OS pointer, 1 px every 50 ms for 4 s, from x,y. */
function wiggle(x: number, y: number) {
	const done = (child: ReturnType<typeof spawn>) =>
		new Promise<void>((resolve) => child.once("exit", () => resolve()));
	if (process.platform === "win32")
		return done(
			spawn(
				"powershell",
				[
					"-NoProfile",
					"-Command",
					`Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);'; for ($i = 0; $i -lt 80; $i++) { [void][W.U]::SetCursorPos(${x} + $i % 2, ${y}); Start-Sleep -Milliseconds 50 }`,
				],
				{ stdio: "inherit" },
			),
		);
	return done(
		spawn(
			"python3",
			[
				"-c",
				`import ctypes,time
x=ctypes.CDLL("libX11.so.6");x.XOpenDisplay.restype=ctypes.c_void_p
d=ctypes.c_void_p(x.XOpenDisplay(None));x.XDefaultRootWindow.restype=ctypes.c_ulong
r=ctypes.c_ulong(x.XDefaultRootWindow(d))
for i in range(80):
  x.XWarpPointer(d,ctypes.c_ulong(0),r,0,0,0,0,${x}+i%2,${y});x.XFlush(d);time.sleep(.05)`,
			],
			{
				stdio: "inherit",
				env: { ...process.env, DISPLAY: process.env.RIFT_E2E_DISPLAY },
			},
		),
	);
}

for (let n = 0; n < Number(process.env.PROBE_N ?? 20); n++)
	test(`probe ${n}`, async ({ appWindow, electronApp }) => {
		if (process.env.IGNORE)
			await electronApp.evaluate(({ BrowserWindow }) => {
				BrowserWindow.getAllWindows()[0]?.setIgnoreMouseEvents(true);
			});
		await appWindow.setViewportSize({ width: 1280, height: 720 });
		await appWindow
			.getByRole("navigation", { name: "Main menu" })
			.getByRole("button", { name: "Database" })
			.click();
		await appWindow.getByRole("row", { name: /Kilnara/ }).click();
		const card = appWindow.getByRole("dialog", {
			name: "Player card: Kilnara",
		});
		await card.getByRole("combobox", { name: "Compare with" }).click();
		await appWindow
			.getByRole("combobox", { name: "Search player" })
			.fill("Tide");
		await appWindow.getByRole("option", { name: /^Tidewren/ }).click();
		const bars = card.getByRole("list", { name: "Bars" });
		await expect(bars.getByRole("listitem")).toHaveCount(5);
		await expect(
			appWindow.getByRole("group", { name: "Similar level" }),
		).toBeHidden();
		await appWindow.evaluate(() => {
			const log: string[] = [];
			Object.assign(window, { probe: log });
			const name = (t: EventTarget | null) =>
				t instanceof Element
					? `${t.tagName}${t.closest("[data-tooltip]") ? "*" : ""}`
					: String(t);
			for (const type of [
				"pointerover",
				"pointerout",
				"pointermove",
				"pointerdown",
				"focusin",
				"focusout",
				"keydown",
				"blur",
				"focus",
				"resize",
			])
				window.addEventListener(
					type,
					(e) => {
						const p = e as PointerEvent;
						log.push(
							`${Math.round(performance.now())} ${type} ${name(e.target)} rel=${name(p.relatedTarget ?? null)} client=${p.clientX},${p.clientY} screen=${p.screenX},${p.screenY}`,
						);
					},
					{ capture: true },
				);
			new MutationObserver(() => {
				const tip = !!document.querySelector('[role="tooltip"]');
				if (log.at(-1)?.endsWith(`tooltip ${tip}`)) return;
				log.push(`${Math.round(performance.now())} tooltip ${tip}`);
			}).observe(document.body, { childList: true, subtree: true });
		});
		const at = await electronApp.evaluate(({ BrowserWindow }) =>
			BrowserWindow.getAllWindows()[0]?.getContentBounds(),
		);
		const moving = process.env.WIGGLE
			? wiggle((at?.x ?? 0) + 300, (at?.y ?? 0) + 500)
			: undefined;
		const box = await bars.getByRole("listitem").first().boundingBox();
		await bars.getByRole("listitem").first().hover();
		const seen = await expect(appWindow.getByRole("tooltip"))
			.toBeVisible()
			.then(
				() => true,
				() => false,
			);
		await moving;
		const os = await electronApp.evaluate(({ BrowserWindow, screen }) => ({
			cursor: screen.getCursorScreenPoint(),
			bounds: BrowserWindow.getAllWindows()[0]?.getContentBounds(),
			focused: BrowserWindow.getAllWindows()[0]?.isFocused(),
			display: screen.getPrimaryDisplay().bounds,
		}));
		const log = await appWindow.evaluate(
			() => (window as unknown as { probe: string[] }).probe,
		);
		console.log(
			`PROBE ${n} seen=${seen} still=${await appWindow.getByRole("tooltip").isVisible()} os=${JSON.stringify(os)} bar=${JSON.stringify(box)}\n  ${log.join("\n  ")}`,
		);
	});
