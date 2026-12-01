import type {
	CONTRACT_VERSION,
	CommandRequest,
	CoreError,
	CoreModule,
	QueryKind,
	QueryParams,
	QueryViews,
} from "@rift-legends/contracts";
import {
	useMutation,
	useQueries,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	use,
	useCallback,
	useEffect,
	useRef,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreApi, CoreFact } from "../../shared/bridge";

/** A request the core answered with `{ ok: false, error }`. */
export class CoreRequestError extends Error {
	constructor(readonly error: CoreError) {
		super(error.code);
		this.name = "CoreRequestError";
	}
}

const CoreContext = createContext<CoreApi | null>(null);

/** Supplies the core API; the app passes `window.riftlegends.core`. */
export function CoreProvider(props: { api: CoreApi; children: ReactNode }) {
	return <CoreContext value={props.api}>{props.children}</CoreContext>;
}

export const useCore = () => {
	const api = use(CoreContext);
	if (!api) throw new Error("useCore needs a CoreProvider");
	return api;
};

/** Calls `listener` with each batch of facts while the component is mounted. */
export function useFacts(listener: (facts: readonly CoreFact[]) => void) {
	const core = useCore();
	const latest = useRef(listener);
	latest.current = listener;
	useEffect(() => core.subscribe((facts) => latest.current(facts)), [core]);
}

/** A query of `kind`: its params and its view come from the catalogs (T3). */
interface CoreQueryOf<K extends QueryKind> {
	readonly v: typeof CONTRACT_VERSION;
	readonly kind: K;
	readonly sessionId: number;
	readonly params: QueryParams<K>;
}

const queryKeyOf = (query: CoreQueryOf<QueryKind>) => [
	"core",
	query.sessionId,
	query.kind,
	query.params,
];

/**
 * Reads several views of the core at once, for a list whose length is not
 * fixed (one query per game, say). Use it for immutable facts: it never
 * fetches again on its own.
 */
export function useCoreQueries<K extends QueryKind>(
	queries: readonly CoreQueryOf<K>[],
) {
	const core = useCore();
	return useQueries({
		queries: queries.map((query) => ({
			queryKey: queryKeyOf(query),
			queryFn: async () => {
				const result = await core.query(query);
				if (!result.ok) throw new CoreRequestError(result.error);
				// The core answers each kind with its view (plan 13, decision 4).
				return result.view as QueryViews[K];
			},
		})),
	});
}

/**
 * Reads a view of the core. It is fetched again only when a fact for which
 * `affectedBy` is true arrives (plan 04, R2).
 */
export function useCoreQuery<K extends QueryKind>(
	query: CoreQueryOf<K>,
	options: {
		affectedBy: (fact: CoreFact) => boolean;
		enabled?: boolean;
	},
) {
	const core = useCore();
	const client = useQueryClient();
	const queryKey = queryKeyOf(query);
	useFacts((facts) => {
		if (facts.some(options.affectedBy)) {
			void client.invalidateQueries({ queryKey, exact: true });
		}
	});
	return useQuery<QueryViews[K], CoreRequestError>({
		queryKey,
		queryFn: async () => {
			const result = await core.query(query);
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.view as QueryViews[K];
		},
		enabled: options.enabled ?? true,
	});
}

const lostCodes = new Set([
	"unknown-session",
	"core-restarted",
	"core-timeout",
]);

/** True when the core no longer has the session the request was for. */
export const sessionLost = (error: CoreRequestError) =>
	lostCodes.has(error.error.code);

/**
 * Opens a session and drops any cached view under its id: a restarted core
 * numbers its sessions from 1 again.
 */
export function useOpenSession(module: CoreModule) {
	const core = useCore();
	const client = useQueryClient();
	return useCallback(async () => {
		const result = await core.open(module);
		if (!result.ok) throw new CoreRequestError(result.error);
		await client.resetQueries({ queryKey: ["core", result.sessionId] });
		return result.sessionId;
	}, [core, client, module]);
}

/**
 * Sends commands to a session of `module`; a rejection becomes a
 * `CoreRequestError`. The module only types the commands it accepts (T4).
 */
export function useCoreCommand<M extends CoreModule>(_module: M) {
	const core = useCore();
	return useMutation<
		{ ok: true; position: number; facts: CoreFact[] },
		CoreRequestError,
		CommandRequest<M>
	>({
		mutationFn: async (command) => {
			const result = await core.send(command);
			if (!result.ok) throw new CoreRequestError(result.error);
			return result;
		},
	});
}

/** The translated text of a core error (plan 04, R3). */
export function CoreErrorMessage({ error }: { error: CoreRequestError }) {
	const { t } = useTranslation();
	return (
		<p role="alert">{t(`errors.${error.error.code}`, error.error.params)}</p>
	);
}
