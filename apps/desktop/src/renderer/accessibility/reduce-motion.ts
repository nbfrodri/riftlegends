import { storedSetting } from "../settings/stored-setting";

/** `always` reduces motion even when the system does not ask (plan 32, A1). */
type ReduceMotion = "system" | "always";

export const REDUCE_MOTION_STORAGE_KEY = "riftlegends.reduceMotion";

const reduceMotion = storedSetting<ReduceMotion>(
	REDUCE_MOTION_STORAGE_KEY,
	(value) => (value === "system" || value === "always" ? value : null),
	"system",
);

export const getReduceMotion = reduceMotion.get;
export const subscribeReduceMotion = reduceMotion.subscribe;

/* `useReducedMotion` (ui-kit) and the CSS read data-motion on <html>. */
function mark(value: ReduceMotion) {
	if (value === "always") document.documentElement.dataset.motion = "reduce";
	else delete document.documentElement.dataset.motion;
}

/** Marks the document from the stored choice; call once at startup. */
export function initReduceMotion(): void {
	mark(getReduceMotion({ reload: true }));
}

export function setReduceMotion(value: ReduceMotion): void {
	mark(value);
	reduceMotion.set(value);
}
