import {
	type CareerBackup,
	type CareerEntry,
	CONTRACT_VERSION,
	type ContentSet,
} from "@rift-legends/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useCallback } from "react";
import type { CareersApi } from "../../shared/bridge";
import type { SeasonHandle } from "../competition/season";
import {
	CoreRequestError,
	useCore,
	useCoreCommand,
	useOpenSession,
} from "../core";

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
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
	}).data;
}

/** Every saved career, the last opened first (L1). */
export function useCareerList() {
	const careers = useCareersApi();
	return useQuery<CareerEntry[], CoreRequestError>({
		queryKey: careersKey,
		queryFn: async () => {
			const result = await careers.list();
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.careers;
		},
	});
}

/** Whether «Abrir» can open it: newer or damaged careers cannot (L2). */
export const canOpen = (career: CareerEntry) =>
	career.status === "ok" || career.status === "upgrade";

/**
 * Opens a career in a session of its own with `career.load` and goes to its
 * home, which takes over that session (L3). A refusal stays on the screen.
 */
export function useOpenCareer() {
	const openSession = useOpenSession("career");
	const command = useCoreCommand("career");
	const navigate = useNavigate();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, string>({
		mutationFn: async (id) => {
			const sessionId = await openSession();
			const { position } = await command.mutateAsync({
				v: CONTRACT_VERSION,
				kind: "career.load",
				sessionId,
				expectedPosition: 0,
				payload: { id },
			});
			client.setQueryData<SeasonHandle>(seasonKey(sessionId), {
				sessionId,
				position: { current: position },
			});
			await navigate({ to: "/carrera", search: { session: sessionId } });
		},
		// Opening stamps the career as the last opened one.
		onSettled: () => client.invalidateQueries({ queryKey: careersKey }),
	});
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
 * over that session (N1). A refusal stays on the screen.
 */
export function useCreateCareer() {
	const openSession = useOpenSession("career");
	const command = useCoreCommand("career");
	const navigate = useNavigate();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, NewCareer>({
		mutationFn: async (career) => {
			const sessionId = await openSession();
			const [seed = 0] = crypto.getRandomValues(new Uint32Array(1));
			const { position } = await command.mutateAsync({
				v: CONTRACT_VERSION,
				kind: "career.create",
				sessionId,
				expectedPosition: 0,
				payload: { ...career, seed },
			});
			client.setQueryData<SeasonHandle>(seasonKey(sessionId), {
				sessionId,
				position: { current: position },
			});
			await navigate({ to: "/carrera", search: { session: sessionId } });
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
		client.removeQueries({ queryKey: ["core", sessionId] });
		client.removeQueries({ queryKey: seasonKey(sessionId) });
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
		},
		onSuccess: () => client.invalidateQueries({ queryKey: careersKey }),
	});
}

/**
 * Main's save dialog, then a `.rlcareer` copy of the career (X1). Cancelling
 * the dialog is not an error.
 */
export function useExportCareer() {
	const careers = useCareersApi();
	return useMutation<void, CoreRequestError, string>({
		mutationFn: async (id) => {
			const result = await careers.export(id);
			if (!result.ok) throw new CoreRequestError(result.error);
		},
	});
}

/** Main's open dialog, then the chosen file as a new career (X2). */
export function useImportCareer() {
	const careers = useCareersApi();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError>({
		mutationFn: async () => {
			const result = await careers.import();
			if (!result.ok) throw new CoreRequestError(result.error);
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

/** Puts a copy in the career's place; the career becomes the safety copy (B4). */
export function useRestoreBackup() {
	const careers = useCareersApi();
	const client = useQueryClient();
	return useMutation<void, CoreRequestError, { id: string; copy: string }>({
		mutationFn: async ({ id, copy }) => {
			const result = await careers.restore(id, copy);
			if (!result.ok) throw new CoreRequestError(result.error);
		},
		// The list and the copies, not the team names' session.
		onSuccess: () =>
			Promise.all([
				client.invalidateQueries({ queryKey: careersKey, exact: true }),
				client.invalidateQueries({ queryKey: [...careersKey, "backups"] }),
			]),
	});
}
