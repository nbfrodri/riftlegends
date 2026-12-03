import { CONTRACT_VERSION, type ContentSet } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { SegmentedControl } from "@rift-legends/ui-kit/components/segmented-control";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { TeamPicker } from "../career/team-picker";
import { appContent } from "../content-set";
import {
	CoreErrorMessage,
	CoreRequestError,
	useCore,
	useCoreQuery,
} from "../core";
import { useCreateCareer } from "./careers";

// «Nueva carrera» (plan 28, N1 and N3): the name, the content, the team of
// plan 14 and ironman. «Empezar» creates the career and opens its home.

const MAX_NAME = 60;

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

const caption = "font-semibold text-[13px] text-muted";

export function NewCareerScreen() {
	const { t } = useTranslation();
	const nameId = useId();
	const nameErrorId = useId();
	const [name, setName] = useState("");
	const [content, setContent] = useState<ContentSet>(appContent);
	const [picked, setPicked] = useState<string | null>(null);
	const [ironman, setIronman] = useState(false);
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
	const defaultName = team && view ? `${team.name} ${view.year}` : "";
	const error = create.error?.error;
	const nameError =
		error?.code === "invalid-command" && error.params.path === "payload.name";
	const otherError =
		create.error && !nameError && error?.code !== "invalid-format"
			? create.error
			: null;
	const loadError = session.error ?? teams.error;

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.6vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
				{t("menu.newCareer")}
			</h1>
			<div className="flex flex-wrap items-start gap-x-8 gap-y-3">
				<div className="flex flex-col gap-1">
					<label htmlFor={nameId} className={caption}>
						{t("newCareer.name")}
					</label>
					<input
						id={nameId}
						type="text"
						value={name}
						maxLength={MAX_NAME}
						placeholder={defaultName}
						aria-invalid={nameError || undefined}
						aria-describedby={nameError ? nameErrorId : undefined}
						onChange={(event) => setName(event.target.value)}
						className="w-[min(360px,40vw)] rounded-control border border-line bg-surface px-2 py-[5px] text-text placeholder:text-muted hover:border-muted aria-invalid:border-bad"
					/>
					{nameError && (
						<p id={nameErrorId} className="text-[13px] text-bad">
							{t("newCareer.nameTooLong", { max: MAX_NAME })}
						</p>
					)}
				</div>
				<div className="flex flex-col gap-1">
					<span aria-hidden="true" className={caption}>
						{t("newCareer.content")}
					</span>
					<SegmentedControl
						label={t("newCareer.content")}
						value={content}
						onChange={(next) => {
							setContent(next);
							setPicked(null);
						}}
						options={[
							{ value: "real", label: t("newCareer.content.real") },
							{ value: "fictional", label: t("newCareer.content.fictional") },
						]}
					/>
				</div>
			</div>
			{loadError && (
				<div className="text-bad">
					<CoreErrorMessage error={loadError} />
				</div>
			)}
			{view && (
				<TeamPicker
					key={content}
					leagues={view.leagues}
					value={team?.id ?? null}
					onChange={setPicked}
					error={error}
				/>
			)}
			<div className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-line border-t pt-[clamp(10px,1.6vh,16px)]">
				<div className="flex min-w-0 items-center gap-3">
					<span aria-hidden="true" className={caption}>
						{t("careers.ironman")}
					</span>
					<SegmentedControl
						label={t("careers.ironman")}
						value={ironman ? "on" : "off"}
						onChange={(next) => setIronman(next === "on")}
						options={[
							{ value: "off", label: t("newCareer.no") },
							{ value: "on", label: t("newCareer.yes") },
						]}
					/>
					<p className="text-muted">{t("newCareer.ironmanNote")}</p>
				</div>
				<Button
					disabled={!team || create.isPending}
					onClick={() => {
						if (!team) return;
						create.mutate({
							team: team.id,
							content,
							name: name.trim() || defaultName,
							ironman,
						});
					}}
				>
					{t("newCareer.start")}
				</Button>
			</div>
			{otherError && (
				<div className="text-bad">
					<CoreErrorMessage error={otherError} />
				</div>
			)}
		</section>
	);
}
