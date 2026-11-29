import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { getPalette, setPalette, subscribePalette } from "./palette";
import {
	getReduceMotion,
	setReduceMotion,
	subscribeReduceMotion,
} from "./reduce-motion";

const title =
	"font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]";

/** Settings > Accessibility (plan 32): reduced motion and the colour-blind palette. */
export function AccessibilitySettings() {
	return (
		<>
			<ReduceMotionSettings />
			<PaletteSettings />
		</>
	);
}

/** Plan 32, A1: follow the system or always reduce motion. */
function ReduceMotionSettings() {
	const { t } = useTranslation();
	const value = useSyncExternalStore(subscribeReduceMotion, getReduceMotion);
	return (
		<section aria-labelledby="settings-motion" className="max-w-[640px]">
			<h2 id="settings-motion" className={title}>
				{t("settings.motion.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.motion.description")}</p>
			<SegmentedControl
				label={t("settings.motion.title")}
				value={value}
				onChange={(next) =>
					setReduceMotion(next === "always" ? "always" : "system")
				}
				options={[
					{ value: "system", label: t("settings.motion.system") },
					{ value: "always", label: t("settings.motion.always") },
				]}
				className="mt-3 text-[13px]"
			/>
		</section>
	);
}

/** Plan 32, A3: the colour-blind side palette. */
function PaletteSettings() {
	const { t } = useTranslation();
	const palette = useSyncExternalStore(subscribePalette, getPalette);
	return (
		<section aria-labelledby="settings-palette" className="max-w-[640px]">
			<h2 id="settings-palette" className={title}>
				{t("settings.palette.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.palette.description")}</p>
			<SegmentedControl
				label={t("settings.palette.title")}
				value={palette === "cvd" ? "on" : "off"}
				onChange={(value) => setPalette(value === "on" ? "cvd" : "default")}
				options={[
					{ value: "off", label: t("settings.palette.off") },
					{ value: "on", label: t("settings.palette.on") },
				]}
				className="mt-3 text-[13px]"
			/>
		</section>
	);
}
