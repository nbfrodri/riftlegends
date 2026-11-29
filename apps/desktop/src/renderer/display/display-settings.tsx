import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
	getFullScreen,
	setFullScreen,
	subscribeFullScreen,
} from "./display-store";

/** Settings > Display: window or full screen (plan 32, D2). */
export function DisplaySettings() {
	const { t } = useTranslation();
	const fullScreen = useSyncExternalStore(subscribeFullScreen, getFullScreen);
	return (
		<section aria-labelledby="settings-display-mode" className="max-w-[640px]">
			<h2
				id="settings-display-mode"
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.display.mode")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.display.description")}</p>
			<SegmentedControl
				label={t("settings.display.mode")}
				value={fullScreen ? "fullScreen" : "window"}
				onChange={(value) => setFullScreen(value === "fullScreen")}
				options={[
					{ value: "window", label: t("settings.display.window") },
					{ value: "fullScreen", label: t("settings.display.fullScreen") },
				]}
				className="mt-3 text-[13px]"
			/>
		</section>
	);
}
