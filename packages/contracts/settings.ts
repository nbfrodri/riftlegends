import { z } from "zod";

/**
 * Settings that main keeps in `userData/settings.json` (plan 32): what
 * Electron needs before the page loads. A file of another version, or one
 * that does not match, is ignored and the defaults apply (D4).
 */
export const MAIN_SETTINGS_VERSION = 1;

/** Interface scales in percent (plan 32, D1); 100 is the default. */
export const UI_SCALES = [90, 100, 110, 125] as const;
export type UiScale = (typeof UI_SCALES)[number];
const uiScaleSchema = z.literal(UI_SCALES);

/** The layout needs 1280×720 CSS pixels, so the window grows with the scale. */
export const minimumWindowSize = (scale: UiScale) => ({
	width: (1280 * scale) / 100,
	height: (720 * scale) / 100,
});

/** The scales whose minimum window fits in a screen's work area. */
export const scalesThatFit = (area: Rectangle): UiScale[] =>
	UI_SCALES.filter((scale) => {
		const minimum = minimumWindowSize(scale);
		return minimum.width <= area.width && minimum.height <= area.height;
	});

/**
 * A saved scale that no longer fits gives way to the largest that does. On a
 * screen smaller than every minimum, only the scales above the default give
 * way (user decision 2), so the app opens at 100 % unless 90 % was saved.
 */
export const fitScale = (scale: UiScale, area: Rectangle): UiScale => {
	const fits = scalesThatFit(area);
	if (fits.includes(scale)) return scale;
	return fits.at(-1) ?? (scale < 100 ? scale : 100);
};

const rectangleSchema = z.object({
	x: z.int(),
	y: z.int(),
	width: z.int().positive(),
	height: z.int().positive(),
});

export const mainSettingsSchema = z.object({
	version: z.literal(MAIN_SETTINGS_VERSION),
	window: z.object({
		/** The window's normal bounds (not maximized nor full screen). */
		bounds: rectangleSchema.optional(),
		maximized: z.boolean(),
		fullScreen: z.boolean(),
	}),
	/** Missing in files saved before the scale existed. */
	zoom: uiScaleSchema.default(100),
});

export type MainSettings = z.infer<typeof mainSettingsSchema>;
export type WindowState = MainSettings["window"];
export type Rectangle = z.infer<typeof rectangleSchema>;

export const defaultMainSettings: MainSettings = {
	version: MAIN_SETTINGS_VERSION,
	window: { maximized: false, fullScreen: false },
	zoom: 100,
};

/** `settings:set`: only the given keys change; the window bounds stay in main. */
export const displaySettingsPatchSchema = z
	.strictObject({ fullScreen: z.boolean(), scale: uiScaleSchema })
	.partial();

export type DisplaySettingsPatch = z.infer<typeof displaySettingsPatchSchema>;

/** What the page reads. */
export interface DisplaySettings {
	fullScreen: boolean;
	scale: UiScale;
	/** The scales that fit the screen the window is on. */
	availableScales: readonly UiScale[];
}
