import {
	CONTRACT_VERSION,
	type ContentSet,
	type CoreError,
} from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { useQuery } from "@tanstack/react-query";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { appContent } from "../content-set";
import {
	CoreErrorMessage,
	CoreRequestError,
	useCore,
	useCoreQuery,
} from "../core";
import { StatsError } from "../database/stats-error";
import { DraftContentProvider } from "../draft/session";
import {
	type CareerSettings,
	CareerSettingsStep,
} from "./career-settings-step";
import { useCreateCareer } from "./careers";
import { ClubStep } from "./club/club-step";

// «Nueva carrera» (plan 28, N1 and §6): the club (#2007), then «Ajustes
// de la carrera» with the name, ironman and sacking. «Empezar» creates the
// career and opens its home. The content is the app's, always the real one
// for the player (#989); the fictional one only comes through the test seam.

/** A session of the career module that only answers `career.teams`. */
function useTeamsSession() {
	const core = useCore();
	return useQuery<number, CoreRequestError>({
		queryKey: ["careers", "new", "session"],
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

/** The clubs to choose from, as a career created with each would start. */
function useClubs(content: ContentSet) {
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
	const failed = session.error ? session : teams;
	return {
		view: teams.data,
		failure: failed.error && { error: failed.error, refetch: failed.refetch },
	};
}

const footer =
	"mt-auto flex justify-between gap-6 border-line border-t pt-[clamp(10px,1.6vh,16px)]";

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
	const { view, failure } = useClubs(content);
	const [retried, setRetried] = useState(false);
	const all =
		view?.leagues.flatMap(({ id: league, teams }) =>
			teams.map(({ id, name }) => ({ id, name, league })),
		) ?? [];
	// The league's first team until the user picks another (plan 14, #803).
	const team = all.find(({ id }) => id === picked) ?? all[0];
	const error = create.error?.error;
	const goTo = (next: typeof step) => {
		setMoved(true);
		setStep(next);
	};

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			{step === "settings" && team && view ? (
				<SettingsStep
					team={team}
					year={view.year}
					settings={settings}
					onChange={setSettings}
					error={error}
					pending={create.isPending}
					onBack={() => goTo("team")}
					onStart={(name) =>
						create.mutate({
							team: team.id,
							content,
							name,
							ironman: settings.ironman,
							sacking: settings.sacking,
							shown: {
								name,
								team: team.id,
								teamName: team.name,
								season: view.year,
							},
						})
					}
				/>
			) : (
				<TeamStep
					clubs={
						view &&
						team && {
							leagues: view.leagues,
							value: team.id,
							onPick: setPicked,
							onNext: () => goTo("settings"),
							error,
						}
					}
					content={content}
					failure={
						failure && {
							...failure,
							refetch: () => {
								setRetried(true);
								return failure.refetch();
							},
						}
					}
					title={
						// The clubs take the place of the button that asked for them.
						<StepTitle key="team" focus={moved || (retried && !!view)}>
							{t("menu.newCareer")}
						</StepTitle>
					}
				/>
			)}
			{create.error && !shownByStep(create.error.error) && (
				<div className="text-bad">
					<CoreErrorMessage error={create.error} />
				</div>
			)}
		</section>
	);
}

/** The refusals that a step shows next to what they are about. */
const shownByStep = (error: CoreError) =>
	error.code === "invalid-format" ||
	(error.code === "invalid-command" && error.params.path === "payload.name");

/** The club, or how its data is doing while there is none to choose. */
function TeamStep({
	clubs,
	content,
	failure,
	title,
}: {
	clubs: Omit<ComponentProps<typeof ClubStep>, "title"> | undefined;
	content: ContentSet;
	failure: ComponentProps<typeof StatsError> | null;
	title: ReactNode;
}) {
	const { t } = useTranslation();
	if (clubs)
		return (
			<DraftContentProvider content={content}>
				<ClubStep {...clubs} title={title} />
			</DraftContentProvider>
		);
	return (
		<>
			{title}
			{failure ? (
				<div className="text-bad">
					<StatsError {...failure} />
				</div>
			) : (
				<p role="status" className="text-muted">
					{t("newCareer.loading")}
				</p>
			)}
			<div className={footer}>
				<Button className="ml-auto" disabled>
					{t("newCareer.next")}
				</Button>
			</div>
		</>
	);
}

/** «Ajustes de la carrera», with the way back and «Empezar». */
function SettingsStep({
	team,
	year,
	settings,
	onChange,
	error,
	pending,
	onBack,
	onStart,
}: Pick<
	ComponentProps<typeof CareerSettingsStep>,
	"team" | "settings" | "onChange" | "error"
> & {
	/** The career's first, for its default name. */
	year: number;
	pending: boolean;
	onBack: () => void;
	onStart: (name: string) => void;
}) {
	const { t } = useTranslation();
	const defaultName = `${team.name} ${year}`;
	return (
		<>
			<StepTitle key="settings" focus>
				{t("newCareer.settings")}
			</StepTitle>
			<CareerSettingsStep
				team={team}
				defaultName={defaultName}
				settings={settings}
				onChange={onChange}
				error={error}
			/>
			<div className={footer}>
				<Button variant="secondary" onClick={onBack}>
					{t("newCareer.back")}
				</Button>
				<Button
					disabled={pending}
					focusableWhenDisabled
					onClick={() => onStart(settings.name.trim() || defaultName)}
				>
					{t("newCareer.start")}
				</Button>
			</div>
		</>
	);
}
