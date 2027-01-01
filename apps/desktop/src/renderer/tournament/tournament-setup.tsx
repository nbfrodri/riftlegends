import {
	CONTRACT_VERSION,
	type CoreError,
	TOURNAMENT_PRESETS,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { SearchSelect } from "@rift-legends/ui-kit/components/search-select";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { appContent } from "../content-set";
import {
	CoreErrorMessage,
	CoreRequestError,
	useCoreCommand,
	useCoreQuery,
} from "../core";
import { teamGroups } from "../draft/setup-screen";
import { TeamCrest } from "../draft/team-crest";
import { gameDate } from "../game-date";
import {
	FEARLESS_MODES,
	type FearlessMode,
	fearlessDefault,
} from "../settings/fearless";
import {
	CUSTOM_TEAMS,
	type CustomForm,
	customStageIds,
	customStages,
	DEFAULT_CUSTOM,
	type Field,
	fieldOf,
	type Mode,
	type Preset,
	sameField,
} from "./tournament-form";
import { CustomEditor, Setting } from "./tournament-format";
import {
	CustomTeams,
	FieldError,
	PresetSlots,
	TeamNotice,
} from "./tournament-teams";

const noFact = () => false;
const MAX_SEED = 2 ** 32 - 1;
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** The text of a core error at its field, in the user's words. */
function useErrorText() {
	const { t } = useTranslation();
	return (error: CoreError, field: Field, block?: string) => {
		if (error.code === "invalid-format") {
			switch (field.kind) {
				case "team":
					return t("tournament.error.duplicate");
				case "teams":
					return t("tournament.error.teams");
				case "humanTeam":
					return t("tournament.error.humanTeam");
				case "stage":
					return String(error.params.path ?? "").endsWith("size") && block
						? t(`tournament.error.size.${block}`, {
								defaultValue: t("tournament.error.stage"),
							})
						: t("tournament.error.stage");
			}
		}
		const { stage, competition } = error.params;
		return t(`errors.${error.code}`, {
			...error.params,
			...(typeof stage === "string" && {
				stage: t(`tournament.stage.${stage}`, { defaultValue: stage }),
			}),
			...(typeof competition === "string" && {
				competition: t(`tournament.preset.${competition}`, {
					defaultValue: competition,
				}),
			}),
		});
	};
}

function tournamentErrors(
	error: CoreError | null,
	stageIds: ReturnType<typeof customStageIds>,
	teams: readonly string[],
	noticeId: string,
	errorText: ReturnType<typeof useErrorText>,
) {
	const field = error && fieldOf(error, stageIds);
	const errorAt = (target: Field, block?: string) =>
		error && field && sameField(field, target)
			? errorText(error, field, block)
			: undefined;

	// A repeated team: every row that holds it is marked, and the footer names it (#1494).
	const teamError =
		error && field?.kind === "team" ? { index: field.index, error } : null;
	const repeated = teamError ? teams[teamError.index] : undefined;
	const noticeAt = (index: number) =>
		repeated !== undefined && teams[index] === repeated ? noticeId : undefined;

	return { errorAt, teamError, repeated, noticeAt };
}

/** U9: preset or custom, teams, my team or watch only, fearless and seed. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function TournamentSetup(props: {
	sessionId: number;
	/** The tournament exists: the session's position, and the user's team if any. */
	onCreated: (position: number, humanTeam: string | null) => void;
}) {
	const { t } = useTranslation();
	const { sessionId } = props;
	const content = appContent();
	const options = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "series.options",
			sessionId,
			params: { content },
		},
		{ affectedBy: noFact },
	);
	const ranked = useMemo(
		() => (options.data?.teams ?? []).slice().sort((a, b) => a.seed - b.seed),
		[options.data],
	);
	const leagues = ranked.some(({ league }) => league);
	const [chosen, setMode] = useState<Mode>("msi");
	const mode: Mode = leagues ? chosen : "custom";
	const preset = mode === "custom" ? null : mode;
	const slots = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "tournament.preset",
			sessionId,
			params: { preset: preset ?? "msi" },
		},
		{ affectedBy: noFact, enabled: preset !== null },
	);
	const [edits, setEdits] = useState<Partial<Record<Preset, string[]>>>({});
	const [custom, setCustom] = useState<CustomForm>(DEFAULT_CUSTOM);
	const [customTeams, setCustomTeams] = useState<string[] | null>(null);
	const [human, setHuman] = useState("");
	// Starts as Settings > Match says; a change here is for this tournament only.
	const [fearless, setFearless] = useState<FearlessMode>(() =>
		fearlessDefault.get(),
	);
	const [seed, setSeed] = useState(randomSeed);
	const [rejected, setRejected] = useState<CoreRequestError | null>(null);
	const { mutateAsync, isPending } = useCoreCommand("season");
	const errorText = useErrorText();
	const humanId = useId();
	const noticeId = useId();

	function selectedTeams(): readonly string[] {
		if (preset === null) {
			return customTeams ?? ranked.slice(0, CUSTOM_TEAMS).map(({ id }) => id);
		}
		return (
			edits[preset] ??
			(slots.data?.preset === preset
				? slots.data.slots.map(({ team }) => team)
				: [])
		);
	}
	const teams = selectedTeams();
	const humanTeam = teams.includes(human) ? human : "";
	const year = options.data?.season ?? Number(gameDate.slice(0, 4));
	// Two teams at least before the core is asked; until then nothing is checked.
	const ready = teams.length >= 2;
	const payload = {
		year,
		seed,
		fearless,
		teams: [...teams],
		format:
			preset === null
				? { kind: "custom" as const, stages: customStages(custom) }
				: { kind: "preset" as const, preset },
		...(humanTeam && { humanTeam }),
	};
	const check = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "tournament.check",
			sessionId,
			params: payload,
		},
		{ affectedBy: noFact, enabled: ready },
	);
	const error = check.data?.error ?? null;
	const stageIds = preset === null ? customStageIds(custom) : [];
	const { errorAt, teamError, repeated, noticeAt } = tournamentErrors(
		error,
		stageIds,
		teams,
		noticeId,
		errorText,
	);

	const nameOf = (id: string) =>
		ranked.find((team) => team.id === id)?.name ?? id;
	const groups = useMemo(
		() => teamGroups(ranked, (n) => t("draft.setup.seed", { n })),
		[ranked, t],
	);
	const humanGroups = [
		{ items: [{ value: "", label: t("tournament.watch") }] },
		{
			items: teams.map((id) => ({
				value: id,
				label: nameOf(id),
				icon: <TeamCrest id={id} name={nameOf(id)} className="size-4" />,
			})),
		},
	];

	const setTeam = (index: number, id: string) => {
		const next = [...teams];
		next[index] = id;
		if (preset === null) setCustomTeams(next);
		else setEdits({ ...edits, [preset]: next });
	};
	const nextTeam = ranked.find(({ id }) => !teams.includes(id))?.id;

	async function start() {
		if (!ready) return;
		try {
			const result = await mutateAsync({
				v: CONTRACT_VERSION,
				kind: "tournament.create",
				sessionId,
				expectedPosition: 0,
				payload,
			});
			props.onCreated(result.position, humanTeam || null);
		} catch (caught) {
			if (!(caught instanceof CoreRequestError)) throw caught;
			setRejected(caught);
		}
	}

	if (!options.data) return null;

	const modes: Mode[] = [...TOURNAMENT_PRESETS, "custom"];

	function renderFooter() {
		const generalError =
			errorAt({ kind: "general" }) ?? errorAt({ kind: "teams" });
		return (
			<footer className="flex items-center justify-between gap-4 border-line border-t pt-[clamp(8px,1.4vh,14px)]">
				<div className="flex min-h-9 min-w-0 items-center">
					{teamError && (
						<TeamNotice
							id={noticeId}
							team={nameOf(repeated ?? "")}
							text={errorText(teamError.error, {
								kind: "team",
								index: teamError.index,
							})}
						/>
					)}
					<div className="min-w-0 text-muted" aria-live="polite">
						{generalError && <FieldError id="" text={generalError} />}
						{rejected && <CoreErrorMessage error={rejected} />}
					</div>
				</div>
				<Button
					disabled={!ready || !check.data || error !== null || isPending}
					onClick={() => void start()}
				>
					{t("tournament.start")}
				</Button>
			</footer>
		);
	}

	return (
		<>
			<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-gap">
				<section
					aria-label={t("tournament.rules")}
					className="min-h-0 min-w-0 scroll-edge bg-panel p-5 short:p-4"
				>
					<Setting
						title={t("tournament.format")}
						note={preset ? t("tournament.formatNote.preset") : undefined}
					>
						<SegmentedControl
							label={t("tournament.format")}
							options={modes.map((value) => ({
								value,
								label: (
									<span className="whitespace-nowrap">
										{t(
											value === "custom"
												? "tournament.custom"
												: `tournament.preset.${value}`,
										)}
									</span>
								),
								disabled: value !== "custom" && !leagues,
							}))}
							value={mode}
							onChange={setMode}
						/>
					</Setting>
					{preset === null && (
						<CustomEditor
							form={custom}
							onChange={setCustom}
							errorAt={(index) =>
								errorAt(
									{ kind: "stage", index },
									index === 0 ? custom.block : custom.playoffs,
								)
							}
						/>
					)}
					<Setting
						title={t("draft.setup.fearless")}
						note={t(`draft.setup.fearlessNote.${fearless}`)}
					>
						<SegmentedControl
							label={t("draft.setup.fearless")}
							options={FEARLESS_MODES.map((value) => ({
								value,
								label: t(`draft.setup.fearless.${value}`),
							}))}
							value={fearless}
							onChange={setFearless}
						/>
					</Setting>
					<Setting
						title={t("tournament.seed")}
						tooltip={t("tournament.seedNote")}
					>
						<div className="flex shrink-0 items-center gap-2">
							<input
								type="text"
								inputMode="numeric"
								aria-label={t("tournament.seed")}
								value={seed}
								onChange={(event) => {
									// Digits only: a text field, without the +/- spin buttons (#608).
									const text = event.target.value;
									const value = Number(text);
									if (/^\d*$/.test(text) && value <= MAX_SEED) setSeed(value);
								}}
								className="w-[128px] rounded-control border border-line bg-surface px-2 py-[5px] text-text tabular-nums hover:border-muted"
							/>
							<Button
								variant="secondary"
								className="px-3 py-[5px]"
								onClick={() => setSeed(randomSeed())}
							>
								{t("tournament.newSeed")}
							</Button>
						</div>
					</Setting>
				</section>
				<section className="flex min-h-0 min-w-0 flex-col bg-panel p-5 short:p-4">
					<div className="flex items-baseline justify-between gap-3">
						<h2 className="font-bold font-display text-xl tracking-heading">
							{t("tournament.teams")}
						</h2>
						<span className="text-muted">
							{t("tournament.teamCount", { count: teams.length })}
						</span>
					</div>
					<div className="mt-2 flex items-center gap-3">
						<span className="w-[118px] shrink-0 font-semibold">
							{t("tournament.myTeam")}
						</span>
						<SearchSelect
							label={t("tournament.myTeam")}
							searchLabel={t("draft.setup.searchTeam")}
							empty={t("draft.setup.noTeam")}
							groups={humanGroups}
							value={humanTeam}
							onChange={setHuman}
							className="w-0 min-w-0 flex-1"
							describedBy={humanId}
						/>
					</div>
					<p
						id={humanId}
						className="mt-1 border-line border-b pr-4 pb-[clamp(6px,1vh,10px)] text-[13px] text-muted"
					>
						{errorAt({ kind: "humanTeam" })}
					</p>
					<div className="mt-1 min-h-0 flex-1 scroll-edge-[20px] short:scroll-edge-[16px]">
						{preset === null ? (
							<CustomTeams
								teams={teams}
								groups={groups}
								onChange={setTeam}
								onRemove={(index) =>
									setCustomTeams(teams.filter((_, i) => i !== index))
								}
								onAdd={() => nextTeam && setCustomTeams([...teams, nextTeam])}
								canAdd={nextTeam !== undefined && teams.length < 32}
								noticeAt={noticeAt}
							/>
						) : (
							<PresetSlots
								slots={slots.data?.preset === preset ? slots.data.slots : []}
								teams={teams}
								groups={groups}
								onChange={setTeam}
								noticeAt={noticeAt}
							/>
						)}
					</div>
				</section>
			</div>
			{renderFooter()}
		</>
	);
}
