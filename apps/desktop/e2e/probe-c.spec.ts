import { expect, test } from "./fixtures";

// Temporary (#2053): who moves the hover away. IGNORE=1 makes the window
// ignore the OS pointer.
test.use({ appEnv: { RIFT_E2E_CONTENT: "fictional" } });

for (let n = 0; n < Number(process.env.PROBE_N ?? 20); n++)
	test(`probe c ${n}`, async ({ appWindow, electronApp }) => {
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
				"mouseleave",
				"pointerleave",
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
		const box = await bars.getByRole("listitem").first().boundingBox();
		await bars.getByRole("listitem").first().hover();
		const seen = await expect(appWindow.getByRole("tooltip"))
			.toBeVisible()
			.then(
				() => true,
				() => false,
			);
		// The probe watches the open tooltip for a while.
		await appWindow.waitForTimeout(2500);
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
			`PROBE c${n} seen=${seen} still=${await appWindow.getByRole("tooltip").isVisible()} os=${JSON.stringify(os)} bar=${JSON.stringify(box)}\n  ${log.join("\n  ")}`,
		);
	});
