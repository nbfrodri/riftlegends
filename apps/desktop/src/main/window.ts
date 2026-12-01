import { join } from "node:path";
import {
	minimumWindowSize,
	type Rectangle,
	type UiScale,
	type WindowState,
} from "@rift-legends/contracts";
import type { BrowserWindowConstructorOptions, WebContents } from "electron";
import { CREDIT_LINK_HOSTS } from "../shared/external-links";

type Placement = Pick<
	BrowserWindowConstructorOptions,
	"x" | "y" | "width" | "height" | "fullscreen"
>;

const contains = (area: Rectangle, x: number, y: number) =>
	x >= area.x &&
	x < area.x + area.width &&
	y >= area.y &&
	y < area.y + area.height;

/**
 * Where the window opens (plan 32, D3): the saved bounds if their centre is
 * on a monitor's work area; otherwise centred on the primary one, never
 * smaller than the minimum for the scale (D1). Without saved bounds Electron
 * centres it.
 */
export function windowPlacement(
	state: WindowState,
	workAreas: readonly Rectangle[],
	primary: Rectangle,
	scale: UiScale = 100,
): Placement {
	const minimum = minimumWindowSize(scale);
	const fullscreen = state.fullScreen;
	const { bounds } = state;
	if (!bounds)
		return {
			width: Math.max(1366, minimum.width),
			height: Math.max(768, minimum.height),
			fullscreen,
		};
	const width = Math.max(minimum.width, bounds.width);
	const height = Math.max(minimum.height, bounds.height);
	const onScreen = workAreas.some((area) =>
		contains(
			area,
			bounds.x + Math.floor(width / 2),
			bounds.y + Math.floor(height / 2),
		),
	);
	if (onScreen) return { x: bounds.x, y: bounds.y, width, height, fullscreen };
	const fitted = {
		width: Math.max(minimum.width, Math.min(width, primary.width)),
		height: Math.max(minimum.height, Math.min(height, primary.height)),
	};
	return {
		x: primary.x + Math.floor((primary.width - fitted.width) / 2),
		y: primary.y + Math.floor((primary.height - fitted.height) / 2),
		...fitted,
		fullscreen,
	};
}

export function createMainWindowOptions(
	placement: Placement = { width: 1366, height: 768 },
	scale: UiScale = 100,
): BrowserWindowConstructorOptions {
	const minimum = minimumWindowSize(scale);
	return {
		title: "Rift Legends",
		frame: false,
		...placement,
		minWidth: minimum.width,
		minHeight: minimum.height,
		webPreferences: {
			// The first paint is already at the saved scale (D1).
			zoomFactor: scale / 100,
			preload: join(__dirname, "../preload/index.js"),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
		},
	};
}

export function secureNavigation(
	contents: Pick<WebContents, "on" | "setWindowOpenHandler">,
	openExternal: (url: string) => Promise<void>,
) {
	contents.on("will-navigate", (event) => event.preventDefault());
	contents.setWindowOpenHandler(({ url }) => {
		const target = URL.parse(url);
		if (
			target?.protocol === "https:" &&
			CREDIT_LINK_HOSTS.includes(target.host) &&
			!target.username &&
			!target.password
		) {
			void openExternal(target.href).catch((error: unknown) => {
				console.error("Could not open the credits link", error);
			});
		}
		return { action: "deny" };
	});
}
