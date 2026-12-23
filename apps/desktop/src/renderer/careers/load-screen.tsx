import {
	type CareerEntry,
	CONTRACT_VERSION,
	type QueryViews,
} from "@rift-legends/contracts";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "@rift-legends/ui-kit/components/alert-dialog";
import { Button } from "@rift-legends/ui-kit/components/button";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
	type RefObject,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import { CoreErrorMessage, CoreRequestError, useCore } from "../core";
import { TeamCrest } from "../draft/team-crest";
import { BackupsDialog } from "./backups-dialog";
import {
	canOpen,
	openListed,
	useCareerList,
	useExportCareer,
	useImportCareer,
	useOpenCareer,
	useRefreshCareers,
	useRemoveCareer,
} from "./careers";
import { Fact, formatGameDate, formatMoment } from "./fact";

// «Cargar» (plan 28, L2, L3, B4 to B6, X1 and X2): a row per saved career
// with «Abrir», «Copias», «Exportar» and «Borrar», and «Importar» above the
// list. An ironman career has no «Copias»; a damaged one with copies has
// «Restaurar copia», and one the disk could not read only «Reintentar» (L7).
// A refusal of the host shows in the career's own row, or
// under the title for imports.

/**
 * Team names of each content set the careers use, from a session of their
 * own. Each set answers on its own, so the real one never holds the rest.
 */
function useTeamNames(contents: readonly string[]) {
	const core = useCore();
	const sets = [...new Set(contents)].sort();
	const session = useQuery({
		queryKey: ["careers", "names"],
		enabled: sets.length > 0,
		queryFn: async () => {
			const opened = await core.open("quick");
			if (!opened.ok) throw new CoreRequestError(opened.error);
			return opened.sessionId;
		},
	});
	const sessionId = session.data;
	const databases = useQueries({
		queries: sets.map((content) => ({
			queryKey: ["careers", "names", sessionId, content],
			enabled: sessionId !== undefined,
			queryFn: async () => {
				const result = await core.query({
					v: CONTRACT_VERSION,
					kind: "content.database",
					sessionId: sessionId as number,
					params: { content },
				});
				if (!result.ok) throw new CoreRequestError(result.error);
				const { teams } = result.view as QueryViews["content.database"];
				return teams.map((team) => [team.id, team.name] as const);
			},
		})),
	});
	const names = new Map(databases.flatMap((query) => query.data ?? []));
	return (id: string) => names.get(id) ?? id;
}

const row =
	"col-span-full grid grid-cols-subgrid items-center gap-y-2 border border-line bg-panel px-4 py-3";
const rowName =
	"truncate font-bold font-display text-[clamp(17px,1.4vw,22px)] leading-tight tracking-heading";

type Unread = Extract<CareerEntry, { status: "unreadable" }>;

/** The career whose button was pressed last, and how to announce its row. */
interface Acted {
	readonly id: RefObject<string | undefined>;
	readonly announce: (text: string) => void;
}

/**
 * The row of a career the player acted on, when reading the list again gives
 * it other buttons: the pressed one is gone, so the row takes the focus unless
 * it is elsewhere, and a screen reader hears `text`, what the row is now.
 */
function useChangedRow(id: string, acted: Acted, text: string) {
	const item = useRef<HTMLLIElement>(null);
	useEffect(() => {
		if (acted.id.current !== id) return;
		acted.id.current = undefined;
		acted.announce(text);
		if (document.activeElement === document.body) item.current?.focus();
	}, [id, acted, text]);
	return item;
}

/**
 * A career the disk could not read (L7): it may be sound, so the row says why
 * and never offers to delete it or to put a copy in its place.
 */
function UnreadRow({
	career,
	acted,
	retrying,
	retry,
}: {
	career: Unread;
	acted: Acted;
	retrying: boolean;
	retry: () => void;
}) {
	const { t } = useTranslation();
	const name = t("careers.unreadable");
	const reason = t(`careers.unreadable.reason.${career.reason}`);
	const item = useChangedRow(career.id, acted, `${name}. ${reason}`);
	return (
		<li ref={item} tabIndex={-1} aria-label={name} className={row}>
			<span aria-hidden="true" className="size-14" />
			<p className={rowName}>{name}</p>
			<p className="col-span-3 text-center text-muted">{reason}</p>
			<Button
				className="justify-self-end"
				disabled={retrying}
				focusableWhenDisabled
				onClick={retry}
			>
				{t("careers.retry")}
			</Button>
		</li>
	);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function CareerRow({
	career,
	acted,
	teamName,
	open,
	remove,
	exportCareer,
}: {
	career: Exclude<CareerEntry, Unread>;
	acted: Acted;
	teamName: (id: string) => string;
	open: ReturnType<typeof useOpenCareer>;
	remove: ReturnType<typeof useRemoveCareer>;
	exportCareer: ReturnType<typeof useExportCareer>;
}) {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const damaged = career.status === "damaged";
	const team = damaged ? "" : teamName(career.team);
	const name = damaged ? t("careers.damaged") : career.name || team;
	const listed = openListed(career, team);
	const item = useChangedRow(
		career.id,
		acted,
		damaged ? name : t("careers.readAgain", { name }),
	);
	const mine = (mutation: {
		variables?: string | { id: string } | undefined;
	}) =>
		(typeof mutation.variables === "string"
			? mutation.variables
			: mutation.variables?.id) === career.id;
	// While a career opens, no row acts, also before its loading screen
	// shows (#1490).
	const busy =
		open.isPending ||
		[remove, exportCareer].some(
			(mutation) => mutation.isPending && mine(mutation),
		);
	// A restored copy opens at once (#1490).
	const openRestored = () => open.mutate({ id: career.id });
	const refresh = useRefreshCareers();
	const listDamage = useCallback(() => {
		acted.id.current = career.id;
		void refresh();
	}, [acted, career.id, refresh]);
	const error: CoreRequestError | null =
		(mine(open) && open.error) ||
		(mine(remove) && remove.error) ||
		(mine(exportCareer) && exportCareer.error) ||
		null;
	const size = new Intl.NumberFormat(language, {
		maximumFractionDigits: 1,
	}).format(career.size / 1_000_000);

	return (
		<li ref={item} tabIndex={-1} aria-label={name} className={row}>
			{damaged ? (
				<span aria-hidden="true" className="size-14" />
			) : (
				<TeamCrest id={career.team} name={team} className="size-14" />
			)}
			<div className="min-w-0">
				<p className={rowName}>{name}</p>
				{!damaged && (
					<p className="mt-0.5 flex gap-3 text-muted">
						<span className="truncate">{team}</span>
						{career.ironman && (
							<span className="font-semibold text-text">
								{t("careers.ironman")}
							</span>
						)}
					</p>
				)}
			</div>
			{/* The facts share the list's three middle columns in every row. */}
			{damaged && (
				<p className="col-span-2 text-center text-muted">
					{t("careers.cannotOpen")}
				</p>
			)}
			<dl
				className={
					damaged ? "" : "col-span-3 grid grid-cols-subgrid items-center"
				}
			>
				{!damaged && (
					<>
						<Fact
							name={t("careers.gameDate")}
							value={formatGameDate(language, career.gameDate)}
							className="text-center"
						/>
						<Fact
							name={t("careers.lastOpened")}
							value={formatMoment(language, career.lastOpened)}
							className="text-center"
						/>
					</>
				)}
				<Fact
					name={t("careers.size")}
					value={t("careers.megabytes", { size })}
					className="text-center"
				/>
			</dl>
			<div className="flex items-center justify-end gap-2">
				{damaged ? (
					career.copies !== 0 && (
						<BackupsDialog
							career={career.id}
							name={name}
							status={career.status}
							shown={listed.shown}
							trigger={t("careers.restoreBackup")}
							disabled={busy}
							onRestored={openRestored}
							onDamage={listDamage}
						/>
					)
				) : (
					<Tooltip
						disabled={canOpen(career)}
						content={t("errors.career-too-new")}
					>
						<Button
							disabled={!canOpen(career) || busy}
							focusableWhenDisabled
							aria-description={
								canOpen(career) ? undefined : t("errors.career-too-new")
							}
							onClick={() => open.mutate(listed)}
						>
							{t("careers.open")}
						</Button>
					</Tooltip>
				)}
				{!damaged && !career.ironman && (
					<BackupsDialog
						career={career.id}
						name={name}
						status={career.status}
						shown={listed.shown}
						trigger={t("careers.backups")}
						disabled={busy}
						onRestored={openRestored}
						onDamage={listDamage}
					/>
				)}
				<Button
					variant="secondary"
					disabled={damaged || busy}
					onClick={() => {
						acted.id.current = career.id;
						exportCareer.mutate(career.id);
					}}
				>
					{t("careers.export")}
				</Button>
				<AlertDialog>
					<AlertDialogTrigger variant="secondary" disabled={busy}>
						{t("careers.delete")}
					</AlertDialogTrigger>
					<AlertDialogContent
						title={t("careers.confirmDelete.title", { name })}
						description={t("careers.confirmDelete.description")}
					>
						<AlertDialogCancel>
							{t("careers.confirmDelete.cancel")}
						</AlertDialogCancel>
						<AlertDialogAction onClick={() => remove.mutate(career.id)}>
							{t("careers.delete")}
						</AlertDialogAction>
					</AlertDialogContent>
				</AlertDialog>
			</div>
			{error && (
				<div className="col-span-full text-bad">
					<CoreErrorMessage error={error} />
				</div>
			)}
		</li>
	);
}

export function LoadScreen() {
	const { t } = useTranslation();
	const list = useCareerList();
	const open = useOpenCareer();
	const remove = useRemoveCareer();
	const exportCareer = useExportCareer();
	const importCareer = useImportCareer();
	const [announcement, announce] = useState("");
	const actedId = useRef<string>(undefined);
	const acted = useMemo(() => ({ id: actedId, announce }), []);
	const careers = list.data ?? [];
	const teamName = useTeamNames(
		careers.flatMap((career) =>
			"contentLabel" in career ? [career.contentLabel] : [],
		),
	);

	return (
		<section className="flex h-full min-h-0 flex-col gap-[clamp(10px,1.4vh,18px)] px-[clamp(14px,1.35vw,28px)] py-[clamp(14px,2.1vh,24px)]">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="font-bold font-display text-[clamp(29px,2.5vw,48px)] uppercase leading-none tracking-heading">
					{t("careers.load")}
				</h1>
				<Button
					variant="secondary"
					disabled={importCareer.isPending || open.isPending}
					onClick={() =>
						importCareer.mutate(undefined, {
							// The imported career opens at once (#1490).
							onSuccess: (id) => id && open.mutate({ id }),
						})
					}
				>
					{t("careers.import")}
				</Button>
			</header>
			{importCareer.error && (
				<div className="text-bad">
					<CoreErrorMessage error={importCareer.error} />
				</div>
			)}
			{list.error && (
				<div className="text-bad">
					<CoreErrorMessage error={list.error} />
				</div>
			)}
			{list.isSuccess && careers.length === 0 && (
				<p className="text-muted">{t("careers.empty")}</p>
			)}
			{careers.length > 0 && (
				<ul
					aria-label={t("careers.list")}
					className="scroll-edge-[clamp(14px,1.35vw,28px)] grid min-h-0 grid-cols-[56px_fit-content(30%)_repeat(3,minmax(0,1fr))_auto] content-start gap-x-5 gap-y-2"
				>
					{careers.map((career) =>
						career.status === "unreadable" ? (
							<UnreadRow
								key={career.id}
								career={career}
								retrying={list.isFetching}
								acted={acted}
								retry={() => {
									actedId.current = career.id;
									list.refetch();
								}}
							/>
						) : (
							<CareerRow
								key={career.id}
								career={career}
								acted={acted}
								teamName={teamName}
								open={open}
								remove={remove}
								exportCareer={exportCareer}
							/>
						),
					)}
				</ul>
			)}
			<p role="status" aria-live="polite" className="sr-only">
				{announcement}
			</p>
		</section>
	);
}
