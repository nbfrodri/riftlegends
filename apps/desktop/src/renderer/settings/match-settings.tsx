import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { speedOptions } from "../match/speed-options";
import { AI_PACES, aiPace } from "./ai-pace";
import {
	type DraftTimerSetting,
	draftTimer,
	TURN_SECONDS,
} from "./draft-timer";
import { FEARLESS_MODES, fearlessDefault } from "./fearless";
import { matchSpeed } from "./match-speed";
import { MY_SERIES_MODES, mySeries } from "./my-series";

const title =
	"font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]";

/** Settings > Match: each piece of plan 32 adds its section here. */
export function MatchSettings() {
	return (
		<>
			<DraftTimerSettings />
			<FearlessSettings />
			<AiPaceSettings />
			<SpeedSettings />
			<MySeriesSettings />
		</>
	);
}

/**
 * Settings > Match (plan 32, E2): the draft timer each new series starts with
 * and the length of each turn.
 */
function DraftTimerSettings() {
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

/**
 * Settings > Match (plan 32, E4): the fearless mode each quick draft and
 * tournament starts with. Its note says what the chosen mode does.
 */
function FearlessSettings() {
	const { t } = useTranslation();
	const mode = useSyncExternalStore(
		fearlessDefault.subscribe,
		fearlessDefault.get,
	);
	return (
		<section aria-labelledby="settings-fearless" className="max-w-[640px]">
			<h2 id="settings-fearless" className={title}>
				{t("draft.setup.fearless")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.fearless.description")}</p>
			<div className="mt-3 grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-3">
				<span className="text-muted">{t("settings.fearless.start")}</span>
				<SegmentedControl
					label={t("draft.setup.fearless")}
					value={mode}
					onChange={fearlessDefault.set}
					options={FEARLESS_MODES.map((value) => ({
						value,
						label: t(`draft.setup.fearless.${value}`),
					}))}
					className="text-[13px]"
				/>
			</div>
			<p className="mt-2 text-[13px] text-muted">
				{t(`draft.setup.fearlessNote.${mode}`)}
			</p>
		</section>
	);
}

/**
 * Settings > Match (#1010): how the AI takes its draft turns. Realistic by
 * default; with reduced motion it never feints.
 */
function AiPaceSettings() {
	const { t } = useTranslation();
	const pace = useSyncExternalStore(aiPace.subscribe, aiPace.get);
	return (
		<section aria-labelledby="settings-ai-pace" className="max-w-[640px]">
			<h2 id="settings-ai-pace" className={title}>
				{t("settings.aiPace.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.aiPace.description")}</p>
			<div className="mt-3 grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-3">
				<span className="text-muted">{t("settings.aiPace.start")}</span>
				<SegmentedControl
					label={t("settings.aiPace.title")}
					value={pace}
					onChange={aiPace.set}
					options={AI_PACES.map((value) => ({
						value,
						label: t(`settings.aiPace.${value}`),
					}))}
					className="text-[13px]"
				/>
			</div>
		</section>
	);
}

/**
 * Settings > Match (plan 32, E3): the speed each series' games start at. A
 * change in the match lasts for that series and leaves this setting alone.
 */
function SpeedSettings() {
	const { t, i18n } = useTranslation();
	const speed = useSyncExternalStore(matchSpeed.subscribe, matchSpeed.get);
	return (
		<section aria-labelledby="settings-speed" className="max-w-[640px]">
			<h2 id="settings-speed" className={title}>
				{t("settings.speed.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.speed.description")}</p>
			<div className="mt-3 grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-3">
				<span className="text-muted">{t("settings.speed.start")}</span>
				<SegmentedControl
					label={t("settings.speed.title")}
					value={speed}
					onChange={matchSpeed.set}
					options={speedOptions(t, i18n.language)}
					className="text-[13px]"
				/>
			</div>
		</section>
	);
}

/**
 * Settings > Match (plan 32, E5): what the advance does when the user's series
 * comes up in a career, Tournament and Sandbox.
 */
function MySeriesSettings() {
	const { t } = useTranslation();
	const mode = useSyncExternalStore(mySeries.subscribe, mySeries.get);
	return (
		<section aria-labelledby="settings-my-series" className="max-w-[640px]">
			<h2 id="settings-my-series" className={title}>
				{t("settings.mySeries.title")}
			</h2>
			<p className="mt-1 text-muted">{t("settings.mySeries.description")}</p>
			<div className="mt-3 grid grid-cols-[auto_auto] items-center justify-start gap-x-6 gap-y-3">
				<span className="text-muted">{t("settings.mySeries.start")}</span>
				<SegmentedControl
					label={t("settings.mySeries.title")}
					value={mode}
					onChange={mySeries.set}
					options={MY_SERIES_MODES.map((value) => ({
						value,
						label: t(`settings.mySeries.${value}`),
					}))}
					className="text-[13px]"
				/>
			</div>
		</section>
	);
}
