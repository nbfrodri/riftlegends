import { describe, expect, it } from "vitest";
import { onDisplay, wantsVirtualDisplay } from "../e2e/virtual-display";

const hyprland = {
	WAYLAND_DISPLAY: "wayland-1",
	DISPLAY: ":0",
	XDG_SESSION_TYPE: "wayland",
	XDG_CURRENT_DESKTOP: "Hyprland",
	XDG_SESSION_DESKTOP: "Hyprland",
	HOME: "/home/user",
};

describe("wantsVirtualDisplay", () => {
	it("hides the windows of a local Linux run when Xvfb is installed", () => {
		expect(wantsVirtualDisplay(hyprland, "linux", true)).toBe(true);
	});

	it("leaves CI, other systems, a missing Xvfb and RIFT_E2E_SHOW alone", () => {
		expect(
			wantsVirtualDisplay({ ...hyprland, CI: "true" }, "linux", true),
		).toBe(false);
		expect(wantsVirtualDisplay(hyprland, "win32", true)).toBe(false);
		expect(wantsVirtualDisplay(hyprland, "linux", false)).toBe(false);
		expect(
			wantsVirtualDisplay({ ...hyprland, RIFT_E2E_SHOW: "1" }, "linux", true),
		).toBe(false);
	});
});

describe("onDisplay", () => {
	it("points the app at the virtual display, as an X11 session without a desktop", () => {
		const env = onDisplay(hyprland, ":42");
		expect(env).toEqual({
			DISPLAY: ":42",
			XDG_SESSION_TYPE: "x11",
			HOME: "/home/user",
		});
	});
});
