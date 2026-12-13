import type { CoreError } from "@rift-legends/contracts";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { competitionName } from "../competition/names";
import { TeamCrest } from "../draft/team-crest";

// «Ajustes de la carrera» (plan 28 §6, #1506): the second step of «Nueva
// carrera», after the team. Only settings whose logic exists show here;
// promotion (#1517) and the formats editor (#1518) join with theirs.

const MAX_NAME = 60;

export interface CareerSettings {
	name: string;
	ironman: boolean;
	sacking: boolean;
}

const caption = "font-semibold text-[13px] text-muted";

export function CareerSettingsStep(props: {
	team: { id: string; name: string; league: string };
	defaultName: string;
	settings: CareerSettings;
	onChange: (settings: CareerSettings) => void;
	error: CoreError | undefined;
}) {
	const { t } = useTranslation();
	const nameId = useId();
	const nameErrorId = useId();
	const { team, settings, error } = props;
	const nameError =
		error?.code === "invalid-command" && error.params.path === "payload.name";
	const set = (change: Partial<CareerSettings>) =>
		props.onChange({ ...settings, ...change });

	return (
		<div className="flex flex-col gap-[clamp(10px,1.6vh,18px)]">
			<section
				aria-label={t("newCareer.chosenTeam")}
				className="flex min-h-[72px] items-center gap-3 border border-line bg-panel px-3 py-2"
			>
				<TeamCrest id={team.id} name={team.name} className="size-12" />
				<div className="min-w-0">
					<p className="font-bold font-display text-lg leading-tight">
						{team.name}
					</p>
					<p className="text-muted">{competitionName(t, team.league)}</p>
					{error?.code === "invalid-format" && (
						<p className="text-[13px] text-bad">
							{t("career.picker.invalidTeam")}
						</p>
					)}
				</div>
			</section>
			<div className="flex w-[min(640px,100%)] flex-col gap-[clamp(12px,2vh,20px)]">
				<div className="flex flex-col gap-1">
					<label htmlFor={nameId} className={caption}>
						{t("newCareer.name")}
					</label>
					<input
						id={nameId}
						type="text"
						value={settings.name}
						maxLength={MAX_NAME}
						placeholder={props.defaultName}
						aria-invalid={nameError || undefined}
						aria-describedby={nameError ? nameErrorId : undefined}
						onChange={(event) => set({ name: event.target.value })}
						className="w-[min(360px,40vw)] rounded-control border border-line bg-surface px-2 py-[5px] text-text placeholder:text-muted hover:border-muted aria-invalid:border-bad"
					/>
					{nameError && (
						<p id={nameErrorId} className="text-[13px] text-bad">
							{t("newCareer.nameTooLong", { max: MAX_NAME })}
						</p>
					)}
				</div>
				<Setting
					label={t("careers.ironman")}
					note={t("newCareer.ironmanNote")}
					value={settings.ironman}
					onChange={(ironman) => set({ ironman })}
				/>
				<Setting
					label={t("newCareer.sacking")}
					note={t("newCareer.sackingNote")}
					value={settings.sacking}
					onChange={(sacking) => set({ sacking })}
				/>
			</div>
		</div>
	);
}

/** A two-option setting: its name, No or Sí, and the line of what it changes. */
function Setting(props: {
	label: string;
	note: string;
	value: boolean;
	onChange: (value: boolean) => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-col gap-1">
			<span aria-hidden="true" className={caption}>
				{props.label}
			</span>
			<SegmentedControl
				label={props.label}
				value={props.value ? "on" : "off"}
				onChange={(next) => props.onChange(next === "on")}
				options={[
					{ value: "off", label: t("newCareer.no") },
					{ value: "on", label: t("newCareer.yes") },
				]}
			/>
			<p className="text-muted">{props.note}</p>
		</div>
	);
}
