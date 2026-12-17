import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TeamPicker } from "../career/team-picker";
import { appContent } from "../content-set";
import {
	CoreErrorMessage,
	CoreRequestError,
	useCore,
	useCoreQuery,
} from "../core";
import {
	type CareerSettings,
	CareerSettingsStep,
} from "./career-settings-step";
import { useCreateCareer } from "./careers";

// «Nueva carrera» (plan 28, N1 and §6): the team of plan 14, then «Ajustes
// de la carrera» with the name, ironman and sacking. «Empezar» creates the
// career and opens its home. The content is the app's, always the real one
// for the player (#989); the fictional one only comes through the test seam.

/** A session of the career module that only answers `career.teams`. */
function useTeamsSession() {
	const core = useCore();
	return useQuery<number, CoreRequestError>({
		queryKey: ["careers", "new", "session"],
		staleTime: Number.POSITIVE_INFINITY,
		queryFn: async () => {
			const opened = await core.open("career");
			if (!opened.ok) throw new CoreRequestError(opened.error);
			return opened.sessionId;
		},
	});
}

/** The step's title, focused when the step changes (J6), not on arrival. */
function StepTitle(props: { children: string; focus: boolean }) {
	const ref = useRef<HTMLHeadingElement>(null);
	const { focus } = props;
	useEffect(() => {
		if (focus) ref.current?.focus();
	}, [focus]);
	return (
		<h1
			ref={ref}
			tabIndex={-1}
			className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading outline-none"
		>
			{props.children}
		</h1>
	);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
export function NewCareerScreen() {
	const { t } = useTranslation();
	const [content] = useState(appContent);
	const [step, setStep] = useState<"team" | "settings">("team");
	const [moved, setMoved] = useState(false);
	const [picked, setPicked] = useState<string | null>(null);
	const [settings, setSettings] = useState<CareerSettings>({
		name: "",
		ironman: false,
		sacking: true,
	});
	const create = useCreateCareer();
	const session = useTeamsSession();
	const teams = useCoreQuery(
		{
			v: CONTRACT_VERSION,
			kind: "career.teams",
			sessionId: session.data ?? 0,
			params: { content },
		},
		{ affectedBy: () => false, enabled: session.isSuccess },
	);
	const view = teams.data;
	const all = view?.leagues.flatMap((league) => league.teams) ?? [];
	// The league's first team until the user picks another (plan 14, #803).
	const team = all.find(({ id }) => id === picked) ?? all[0];
	const league = view?.leagues.find(({ teams }) =>
		teams.some(({ id }) => id === team?.id),
	);
	const defaultName = team && view ? `${team.name} ${view.year}` : "";
	const error = create.error?.error;
	const shownByStep =
		error?.code === "invalid-format" ||
		(error?.code === "invalid-command" && error.params.path === "payload.name");
	const otherError = create.error && !shownByStep ? create.error : null;
	const loadError = session.error ?? teams.error;
	const goTo = (next: typeof step) => {
		setMoved(true);
		setStep(next);
	};

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			{step === "team" ? (
				<>
					<StepTitle key="team" focus={moved}>
						{t("menu.newCareer")}
					</StepTitle>
					{loadError && (
						<div className="text-bad">
							<CoreErrorMessage error={loadError} />
						</div>
					)}
					{view && (
						<TeamPicker
							leagues={view.leagues}
							value={team?.id ?? null}
							onChange={setPicked}
							error={error}
						/>
					)}
					<div className="mt-auto flex justify-end border-line border-t pt-[clamp(10px,1.6vh,16px)]">
						<Button disabled={!team} onClick={() => goTo("settings")}>
							{t("newCareer.next")}
						</Button>
					</div>
				</>
			) : (
				<>
					<StepTitle key="settings" focus={moved}>
						{t("newCareer.settings")}
					</StepTitle>
					{team && league && (
						<CareerSettingsStep
							team={{ id: team.id, name: team.name, league: league.id }}
							defaultName={defaultName}
							settings={settings}
							onChange={setSettings}
							error={error}
						/>
					)}
					<div className="mt-auto flex justify-between gap-6 border-line border-t pt-[clamp(10px,1.6vh,16px)]">
						<Button variant="secondary" onClick={() => goTo("team")}>
							{t("newCareer.back")}
						</Button>
						<Button
							disabled={!team || create.isPending}
							focusableWhenDisabled
							onClick={() => {
								if (!team) return;
								const careerName = settings.name.trim() || defaultName;
								create.mutate({
									team: team.id,
									content,
									name: careerName,
									ironman: settings.ironman,
									sacking: settings.sacking,
									shown: {
										name: careerName,
										team: team.id,
										teamName: team.name,
										season: view?.year,
									},
								});
							}}
						>
							{t("newCareer.start")}
						</Button>
					</div>
				</>
			)}
			{otherError && (
				<div className="text-bad">
					<CoreErrorMessage error={otherError} />
				</div>
			)}
		</section>
	);
}
