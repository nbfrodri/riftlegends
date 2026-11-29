import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { getPalette, setPalette, subscribePalette } from "./palette";

/** Settings > Accessibility (plan 32, A3): the colour-blind side palette. */
export function AccessibilitySettings() {
	const { t } = useTranslation();
	const palette = useSyncExternalStore(subscribePalette, getPalette);
	return (
		<section aria-labelledby="settings-palette" className="max-w-[640px]">
			<h2
				id="settings-palette"
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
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
