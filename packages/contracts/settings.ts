import { z } from "zod";

/**
 * Settings that main keeps in `userData/settings.json` (plan 32): what
 * Electron needs before the page loads. A file of another version, or one
 * that does not match, is ignored and the defaults apply (D4).
 */
export const MAIN_SETTINGS_VERSION = 1;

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
});

export type MainSettings = z.infer<typeof mainSettingsSchema>;
export type WindowState = MainSettings["window"];
export type Rectangle = z.infer<typeof rectangleSchema>;

export const defaultMainSettings: MainSettings = {
	version: MAIN_SETTINGS_VERSION,
	window: { maximized: false, fullScreen: false },
};

/** What the page reads and changes; the window bounds stay in main. */
const displaySettingsSchema = z.strictObject({
	fullScreen: z.boolean(),
});

export type DisplaySettings = z.infer<typeof displaySettingsSchema>;

/** `settings:set`: only the given keys change. */
export const displaySettingsPatchSchema = displaySettingsSchema.partial();
