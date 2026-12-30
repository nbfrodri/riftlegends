import {
	type CareerBackup,
	type CareerEntry,
	type CareerHealth,
	CONTRACT_VERSION,
	type CommandRequest,
	type ContentSet,
} from "@rift-legends/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useCallback } from "react";
import type { CareersApi, CoreFact } from "../../shared/bridge";
import type { SeasonHandle } from "../competition/season";
import { dropSeasonQueries } from "../competition/season-cache";
import {
	CoreRequestError,
	useCore,
	useCoreCommand,
	useOpenSession,
} from "../core";
import { type CareerShown, useCareerEntry } from "./career-entry";
import { trimSeenMail } from "./seen-marks";
import { markSeries } from "./series-mark";

// The careers saved on disk (plan 28): the list, opening, deleting,
// restoring a copy of, exporting and importing one.
// The renderer only names careers by the id the host gave them.

const CareersContext = createContext<CareersApi | null>(null);

/** Supplies the career library; the app passes `window.riftlegends.careers`. */
export function CareersProvider(props: {
	api: CareersApi;
	children: ReactNode;
}) {
	return <CareersContext value={props.api}>{props.children}</CareersContext>;
}

const useCareersApi = () => {
	const api = use(CareersContext);
	if (!api) throw new Error("useCareersApi needs a CareersProvider");
	return api;
};

const careersKey = ["careers"];

/**
 * The season of an open career and the position of its next fact, kept for as
 * long as its session lives: Ajustes and back find it as it was.
 */
const seasonKey = (sessionId: number) => ["career", sessionId];

/** The season of the career open in `sessionId` (plan 14, K1). */
export function useCareerSeason(sessionId: number) {
	return useQuery<SeasonHandle>({
		queryKey: seasonKey(sessionId),
		// Opening or creating the career sets it; this is only a fallback.
		queryFn: () => ({ sessionId, position: { current: 0 } }),
		gcTime: Number.POSITIVE_INFINITY,
	}).data;
}

/** Every saved career, the last opened first (L1). */
export function useCareerList() {
	const careers = useCareersApi();
	return useQuery<CareerEntry[], CoreRequestError>({
		queryKey: careersKey,
		// Another instance can change the last opened career without a core fact (L4).
		staleTime: 0,
		queryFn: async () => {
			const result = await careers.list();
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.careers;
		},
	});
}

/** Whether «Abrir» can open it: newer, damaged or unread careers cannot (L2). */
export const canOpen = (career: CareerEntry) =>
	career.status === "ok" || career.status === "upgrade";

/** What the loading screen shows of a career of the list (#1490). */
const shownOf = (career: CareerEntry, teamName?: string): CareerShown =>
	!("gameDate" in career)
		? {}
		: {
				name: career.name,
				team: career.team,
				teamName,
				gameDate: career.gameDate,
				updating: career.status === "upgrade",
			};

/** A career to open: its id, and what the screen already knows of it. */
export interface CareerToOpen {
	id: string;
	/** Read from the list when missing, as after importing or restoring. */
	shown?: CareerShown;
}

/**
 * Opens a career in a session of its own with `career.load` and goes to its
 * home, which takes over that session (L3). The loading screen covers it
 * until the home is ready (#1490). A refusal stays on the screen.
 */
export function useOpenCareer() {
	const careers = useCareersApi();
	const enter = useEnterCareer();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, CareerToOpen>({
		mutationFn: ({ id, shown }) =>
			enter(
				(sessionId) => ({
					v: CONTRACT_VERSION,
					kind: "career.load",
					sessionId,
					expectedPosition: 0,
					payload: { id },
				}),
				shown ??
					(async () => {
						const listed = await careers.list();
						const career = listed.ok
							? listed.careers.find((entry) => entry.id === id)
							: undefined;
						return career ? shownOf(career) : {};
					}),
				id,
			),
		// Opening stamps the career as the last opened one.
		onSettled: () => client.invalidateQueries({ queryKey: careersKey }),
	});
}

/** «Abrir» or «Continuar» on a career of the list. */
export const openListed = (career: CareerEntry, teamName?: string) => ({
	id: career.id,
	shown: shownOf(career, teamName),
});

/** The id the core gave to the career these facts create. */
const createdIn = (facts: readonly CoreFact[]) => {
	const id = facts.find(({ type }) => type === "career.created")?.id;
	return typeof id === "string" ? id : undefined;
};

/**
 * Sends the command that loads or creates a career in a session of its own,
 * behind the loading screen, and goes to its home. The screen shows what is
 * known at once and, if `shown` reads it, the rest when it arrives; until then
 * a restore leaves what it was showing. `opened` is the id of a saved one. A refusal
 * takes the screen away and throws.
 */
function useEnterCareer() {
	const openSession = useOpenSession("career");
	const command = useCoreCommand("career");
	const navigate = useNavigate();
	const client = useQueryClient();
	const entry = useCareerEntry();
	return async (
		start: (sessionId: number) => CommandRequest<"career">,
		shown: CareerShown | (() => Promise<CareerShown>),
		opened?: string,
	) => {
		entry.show(typeof shown === "function" ? undefined : shown);
		try {
			if (typeof shown === "function") entry.show(await shown());
			const sessionId = await openSession();
			const { position, facts } = await command.mutateAsync(start(sessionId));
			if (opened !== undefined) trimSeenMail(opened, position);
			client.setQueryData<SeasonHandle>(seasonKey(sessionId), {
				sessionId,
				position: { current: position },
				career: opened ?? createdIn(facts),
			});
			await navigate({ to: "/carrera", search: { session: sessionId } });
		} catch (error) {
			entry.hide();
			throw error;
		}
	};
}

/** What «Nueva carrera» asks for (N1). */
export interface NewCareer {
	team: string;
	content: ContentSet;
	name: string;
	ironman: boolean;
	sacking: boolean;
}

/**
 * Creates a career in a session of its own and goes to its home, which takes
 * over that session (N1), behind the loading screen with what the form knows
 * (#1490). A refusal stays on the screen.
 */
export function useCreateCareer() {
	const enter = useEnterCareer();
	const client = useQueryClient();
	return useMutation<
		void,
		CoreRequestError,
		NewCareer & { shown: CareerShown }
	>({
		mutationFn: ({ shown, ...career }) => {
			const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
			return enter(
				(sessionId) => ({
					v: CONTRACT_VERSION,
					kind: "career.create",
					sessionId,
					expectedPosition: 0,
					payload: { ...career, seed },
				}),
				shown,
			);
		},
		// Only the list: the screen's own session stays open.
		onSuccess: () =>
			client.invalidateQueries({ queryKey: careersKey, exact: true }),
	});
}

/**
 * «Menú principal» from the career (plan 14, M5): goes to the menu and ends
 * the career's session, which closes its file (already saved). «Continuar»
 * opens it again where it was.
 */
export function useLeaveCareer(sessionId: number) {
	const core = useCore();
	const navigate = useNavigate();
	const client = useQueryClient();
	return useCallback(async () => {
		// Sent first: the core handles a later «Continuar» after it.
		const ended = core.end(sessionId);
		await navigate({ to: "/", replace: true });
		await ended;
		dropSeasonQueries(client, sessionId);
		client.removeQueries({ queryKey: seasonKey(sessionId) });
		client.removeQueries({ queryKey: ["careerPlaying", sessionId] });
		client.removeQueries({ queryKey: ["careerPending", sessionId] });
		client.removeQueries({ queryKey: ["careerBoard", sessionId] });
		await client.invalidateQueries({ queryKey: careersKey });
	}, [core, navigate, client, sessionId]);
}

/** Deletes a closed career with its journals and its backups (B6). */
export function useRemoveCareer() {
	const careers = useCareersApi();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, string>({
		mutationFn: async (id) => {
			const result = await careers.remove(id);
			if (!result.ok) throw new CoreRequestError(result.error);
			markSeries(id, undefined);
		},
		onSuccess: () => client.invalidateQueries({ queryKey: careersKey }),
	});
}

/** Refusals that say a career is not as the list shows it (L7). */
const STALE_LIST = new Set(["career-unreadable", "career-damaged"]);

/**
 * Main's save dialog, then a `.rlcareer` copy of the career (X1). Cancelling
 * the dialog is not an error. A career it finds unreadable or damaged changes
 * its row, so the list is read again.
 */
export function useExportCareer() {
	const careers = useCareersApi();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, string>({
		mutationFn: async (id) => {
			const result = await careers.export(id);
			if (!result.ok) throw new CoreRequestError(result.error);
		},
		onError: ({ error }) =>
			STALE_LIST.has(error.code)
				? client.invalidateQueries({ queryKey: careersKey, exact: true })
				: undefined,
	});
}

/**
 * Main's open dialog, then the chosen file as a new career (X2). Answers its
 * id, which «Cargar» opens (#1490), or nothing if the dialog was cancelled.
 */
export function useImportCareer() {
	const careers = useCareersApi();
	const client = useQueryClient();
	return useMutation<string | undefined, CoreRequestError>({
		mutationFn: async () => {
			const result = await careers.import();
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.canceled ? undefined : result.id;
		},
		// Only the list: the team names keep their session.
		onSuccess: () =>
			client.invalidateQueries({ queryKey: careersKey, exact: true }),
	});
}

/** The copies of a career it may restore, while its dialog is open (B4, B5). */
export function useCareerBackups(id: string, enabled: boolean) {
	const careers = useCareersApi();
	return useQuery<CareerBackup[], CoreRequestError>({
		queryKey: [...careersKey, "backups", id],
		enabled,
		// The copies change while the game plays: read them at each opening.
		staleTime: 0,
		gcTime: 0,
		queryFn: async () => {
			const result = await careers.backups(id);
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.backups;
		},
	});
}

/**
 * What a restore would do with the career, while its dialog is open (#1948).
 * Apart from the copies: it reads the whole career, which can take seconds.
 */
export function useCareerHealth(id: string, enabled: boolean) {
	const careers = useCareersApi();
	return useQuery<CareerHealth, CoreRequestError>({
		queryKey: [...careersKey, "health", id],
		enabled,
		staleTime: 0,
		gcTime: 0,
		// The core answers the same to the same file (#1747): say why at once.
		retry: false,
		queryFn: async () => {
			const result = await careers.check(id);
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.health;
		},
	});
}

/** Reads the list again: a career of it is not as it was listed. */
export function useRefreshCareers() {
	const client = useQueryClient();
	return useCallback(
		() => client.invalidateQueries({ queryKey: careersKey, exact: true }),
		[client],
	);
}

/**
 * Puts a copy in the career's place; a sound one becomes the safety copy (B4).
 * It can take seconds in a long career, so the loading screen says so (#1978)
 * and stays for `onRestored`, which opens the career and so reads the list
 * again. A refusal takes the screen away.
 */
export function useRestoreBackup(onRestored: () => void) {
	const careers = useCareersApi();
	const entry = useCareerEntry();
	return useMutation<
		void,
		CoreRequestError,
		{ id: string; copy: string; shown: CareerShown }
	>({
		mutationFn: async ({ id, copy, shown }) => {
			entry.show({ ...shown, restoring: true });
			try {
				const result = await careers.restore(id, copy);
				if (!result.ok) throw new CoreRequestError(result.error);
			} catch (error) {
				entry.hide();
				throw error;
			}
			onRestored();
		},
	});
}
