import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
	type DraftTimerSetting,
	draftTimer,
	TURN_SECONDS,
} from "./draft-timer";

const title =
	"font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]";

/**
 * Settings > Match (plan 32, E2): the draft timer each new series starts with
 * and the length of each turn.
 */
export function DraftTimerSettings() {
	const { t } = useTranslation();
	const setting = useSyncExternalStore(draftTimer.subscribe, draftTimer.get);
	const update = (change: Partial<DraftTimerSetting>) =>
		draftTimer.set({ ...draftTimer.get(), ...change });
	return (
		<section aria-labelledby="settings-timer" className="max-w-[640px]">
			<h2 id="settings-timer" className={title}>
				{t("settings.timer.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.timer.description")}</p>
			<div className="mt-3 grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-3">
				<span className="text-muted">{t("settings.timer.start")}</span>
				<SegmentedControl
					label={t("settings.timer.title")}
					value={setting.enabled ? "on" : "off"}
					onChange={(value) => update({ enabled: value === "on" })}
					options={[
						{ value: "off", label: t("settings.timer.off") },
						{ value: "on", label: t("settings.timer.on") },
					]}
					className="text-[13px]"
				/>
				<span className="text-muted">{t("settings.timer.length")}</span>
				<SegmentedControl
					label={t("settings.timer.length")}
					value={String(setting.seconds)}
					onChange={(value) => {
						const seconds = TURN_SECONDS.find((s) => String(s) === value);
						if (seconds) update({ seconds });
					}}
					options={TURN_SECONDS.map((seconds) => ({
						value: String(seconds),
						label: t("settings.timer.seconds", { seconds }),
					}))}
					className="text-[13px]"
				/>
			</div>
		</section>
	);
}
