import {
	minimumWindowSize,
	UI_SCALES,
	type UiScale,
} from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
	getDisplaySettings,
	refreshDisplaySettings,
	setFullScreen,
	setScale,
	subscribeDisplaySettings,
} from "./display-store";

const heading =
	"font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]";

/** Settings > Display: window or full screen (plan 32, D2) and the scale (D1). */
export function DisplaySettings() {
	const { t, i18n } = useTranslation();
	const display = useSyncExternalStore(
		subscribeDisplaySettings,
		getDisplaySettings,
	);
	// The window may have moved to another screen since the app started.
	useEffect(refreshDisplaySettings, []);
	const percent = new Intl.NumberFormat(i18n.language, { style: "percent" });
	const scaleOption = (scale: UiScale) => {
		const label = percent.format(scale / 100);
		if (display.availableScales.includes(scale)) return { label };
		const reason = t("settings.display.scaleTooBig", {
			scale: label,
			...minimumWindowSize(scale),
		});
		return {
			disabled: true,
			label: (
				<Tooltip content={reason}>
					<span>
						{label}
						<span className="sr-only">. {reason}</span>
					</span>
				</Tooltip>
			),
		};
	};
	return (
		<div className="flex max-w-[640px] flex-col gap-8">
			<section aria-labelledby="settings-display-mode">
				<h2 id="settings-display-mode" className={heading}>
					{t("settings.display.mode")}
				</h2>
				<p className="mt-1 text-muted">{t("settings.display.description")}</p>
				<SegmentedControl
					label={t("settings.display.mode")}
					value={display.fullScreen ? "fullScreen" : "window"}
					onChange={(value) => setFullScreen(value === "fullScreen")}
					options={[
						{ value: "window", label: t("settings.display.window") },
						{ value: "fullScreen", label: t("settings.display.fullScreen") },
					]}
					className="mt-3 text-[13px]"
				/>
			</section>
			<section aria-labelledby="settings-display-scale">
				<h2 id="settings-display-scale" className={heading}>
					{t("settings.display.scale")}
				</h2>
				<p className="mt-1 text-muted">
					{t("settings.display.scaleDescription")}
				</p>
				<SegmentedControl
					label={t("settings.display.scale")}
					value={String(display.scale)}
					onChange={(value) => setScale(Number(value) as UiScale)}
					options={UI_SCALES.map((scale) => ({
						value: String(scale),
						...scaleOption(scale),
					}))}
					className="mt-3 text-[13px]"
				/>
			</section>
		</div>
	);
}
