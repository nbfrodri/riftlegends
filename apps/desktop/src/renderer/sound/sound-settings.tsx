import { IconButton } from "@rift-legends/ui-kit/components/icon-button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@rift-legends/ui-kit/components/select";
import { Slider } from "@rift-legends/ui-kit/components/slider";
import { Volume2, VolumeX } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { isMusicChoice, MUSIC_TRACKS } from "./music-tracks";
import {
	getSoundSettings,
	type SoundSettings as Settings,
	setSoundSettings,
	subscribeSoundSettings,
} from "./settings";

const volumes = [
	{ level: "master", muted: "masterMuted", mute: "muteMaster" },
	{ level: "music", muted: "musicMuted", mute: "muteMusic" },
	{ level: "effects", muted: "effectsMuted", mute: "muteEffects" },
] as const;

/**
 * Settings: master, music and effects volume, each with a slider and mute
 * (#472), and the background music track (#835).
 */
export function SoundSettings() {
	const { t } = useTranslation();
	const settings = useSyncExternalStore(
		subscribeSoundSettings,
		getSoundSettings,
	);
	const update = (change: Partial<Settings>) =>
		setSoundSettings({ ...getSoundSettings(), ...change });
	const format = (value: number) => t("settings.sound.value", { value });
	const trackLabel = t("settings.sound.track");
	const tracks = [
		{ value: "all", label: t("settings.sound.trackAll") },
		...MUSIC_TRACKS.map((track) => ({ value: track.id, label: track.title })),
	];
	return (
		<section aria-labelledby="settings-sound" className="max-w-[640px]">
			<h2
				id="settings-sound"
				className="font-bold font-display text-[clamp(16px,1.45vw,23px)] leading-[1.1] tracking-[-0.045em]"
			>
				{t("settings.sound.title")}
			</h2>
			<div className="mt-3 grid grid-cols-[auto_minmax(0,1fr)_3.5rem_auto] items-center gap-x-3 gap-y-2">
				{volumes.map(({ level, muted, mute }) => {
					const label = t(`settings.sound.${level}`);
					return (
						<div key={level} className="contents">
							<span className="text-muted">{label}</span>
							<Slider
								label={label}
								min={0}
								max={100}
								value={settings[level]}
								onChange={(value) => update({ [level]: value })}
								format={format}
							/>
							<span
								aria-hidden="true"
								className={`text-right tabular-nums ${settings[muted] ? "text-muted" : "text-text"}`}
							>
								{format(settings[level])}
							</span>
							<IconButton
								label={t(`settings.sound.${mute}`)}
								icon={settings[muted] ? VolumeX : Volume2}
								aria-pressed={settings[muted]}
								onClick={() => update({ [muted]: !settings[muted] })}
							/>
						</div>
					);
				})}
				<span className="text-muted">{trackLabel}</span>
				<Select
					items={tracks}
					value={settings.track}
					onValueChange={(value) => {
						if (isMusicChoice(value)) update({ track: value });
					}}
				>
					<SelectTrigger
						aria-label={trackLabel}
						className="col-span-3 justify-self-start"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{tracks.map(({ value, label }) => (
							<SelectItem key={value} value={value}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		</section>
	);
}
