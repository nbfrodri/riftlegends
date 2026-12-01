import { storedSetting } from "../settings/stored-setting";

/** `cvd` swaps the red side for orange (plan 32, A3); see `tokens.css`. */
type Palette = "default" | "cvd";

export const PALETTE_STORAGE_KEY = "riftlegends.palette";

const palette = storedSetting<Palette>(
	PALETTE_STORAGE_KEY,
	(value) => (value === "cvd" || value === "default" ? value : null),
	"default",
);

export const getPalette = palette.get;
export const subscribePalette = palette.subscribe;

function mark(value: Palette) {
	if (value === "cvd") document.documentElement.dataset.palette = "cvd";
	else delete document.documentElement.dataset.palette;
}

/** Marks the document from the stored choice; call once at startup. */
export function initPalette(): void {
	mark(getPalette({ reload: true }));
}

export function setPalette(value: Palette): void {
	mark(value);
	palette.set(value);
}
