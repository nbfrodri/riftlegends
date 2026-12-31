import {
	type CONTRACT_VERSION,
	type CommandRequest,
	type CoreError,
	type CoreModule,
	type DirectorRefusal,
	EXPORT_FAILURES,
	PLAYER_MOVE_FACTS,
	type QueryKind,
	type QueryParams,
	type QueryViews,
} from "@rift-legends/contracts";
import {
	keepPreviousData,
	type Query,
	QueryClient,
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
	useMemo,
	useRef,
	useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { CoreApi, CoreFact } from "../../shared/bridge";
import { useCareerSession } from "../careers/career-session";
import { diskReason, reasonKey, SaveFailedDialog } from "./save-failed";

/** A request the core answered with `{ ok: false, error }`. */
export class CoreRequestError extends Error {
	constructor(readonly error: CoreError) {
		super(error.code);
		this.name = "CoreRequestError";
	}
}

const CoreContext = createContext<CoreApi | null>(null);

/**
 * Supplies the core API; the app passes `window.riftlegends.core`. A command
 * that could not be saved opens «Could not save», whichever screen sent it
 * (plan 28, G2); the screen still gets the rejection.
 */
export function CoreProvider(props: { api: CoreApi; children: ReactNode }) {
	const [failure, setFailure] = useState<CoreError | null>(null);
	const api = useMemo<CoreApi>(
		() => ({
			open: (module) => props.api.open(module),
			query: (query) => props.api.query(query),
			end: (sessionId) => props.api.end(sessionId),
			subscribe: (listener) => props.api.subscribe(listener),
			send: async (command) => {
				const result = await props.api.send(command);
				if (!result.ok && result.error.code === "save-failed")
					setFailure(result.error);
				return result;
			},
		}),
		[props.api],
	);
	return (
		<CoreContext value={api}>
			<CoreQueryInvalidator />
			{props.children}
			{failure && (
				<SaveFailedDialog error={failure} onClose={() => setFailure(null)} />
			)}
		</CoreContext>
	);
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

export function createQueryClient() {
	// The core is local: without this, TanStack Query pauses every query and
	// command while the machine has no network (#1947).
	const networkMode = "always";
	return new QueryClient({
		defaultOptions: {
			mutations: { networkMode },
			queries: {
				networkMode,
				staleTime: Number.POSITIVE_INFINITY,
				refetchOnWindowFocus: false,
			},
		},
	});
}

type CoreQueryMeta = { affectedBy: (fact: CoreFact) => boolean };

function CoreQueryInvalidator() {
	const client = useQueryClient();
	useFacts((facts) => {
		const predicate = (query: Query) => {
			if (query.queryKey[0] !== "core") return false;
			const meta = query.meta as CoreQueryMeta | undefined;
			return meta?.affectedBy ? facts.some(meta.affectedBy) : false;
		};
		// An initial fetch would otherwise be reused, and its pre-fact result
		// would clear the invalidation. Inactive fetches can finish late too.
		void client.cancelQueries({ predicate, fetchStatus: "fetching" });
		void client.invalidateQueries({ predicate, refetchType: "active" });
	});
	return null;
}

/** A query of `kind`: its params and its view come from the catalogs (T3). */
interface CoreQueryOf<K extends QueryKind> {
	readonly v: typeof CONTRACT_VERSION;
	readonly kind: K;
	readonly sessionId: number;
	readonly params: QueryParams<K>;
}

/**
 * The core gives the same answer to the same state, so a query never asks
 * again on its own after a failure: the screen shows it at once (#1747).
 */
const NO_RETRY = { retry: false } as const;

export const queryKeyOf = (query: CoreQueryOf<QueryKind>) => [
	"core",
	query.sessionId,
	query.kind,
	query.params,
];

// Metadata belongs to the key, not the observer. Shared views need the
// same rule even when the last reader only displays a snapshot.
const competitionFact = (fact: CoreFact) =>
	fact.type.startsWith("competition.");
const seasonFact = (fact: CoreFact) =>
	competitionFact(fact) || fact.type.startsWith("season.");
const careerFact = (fact: CoreFact) =>
	competitionFact(fact) || fact.type.startsWith("career.");
const anyFact = () => true;
const newSeason = (fact: CoreFact) => fact.type === "season.created";
const profileFact = (fact: CoreFact) =>
	competitionFact(fact) || newSeason(fact);
const pastFact = (fact: CoreFact) =>
	profileFact(fact) || rosterFact(fact) || fact.type.startsWith("staff.");
/** What a game counts with: the last results and, once drafted, the roles. */
const previewFact = (fact: CoreFact) =>
	newSeason(fact) ||
	fact.type === "series.started" ||
	fact.type === "game.finished" ||
	fact.type === "draft.rolesAssigned";
const sharedRules: Partial<Record<QueryKind, CoreQueryMeta["affectedBy"]>> = {
	"competition.bracket": seasonFact,
	"competition.schedule": seasonFact,
	// It says which places are of the league of the user's club, and what of the
	// market stops it. A search that comes back is a day to stop on.
	"season.overview": (fact) =>
		seasonFact(fact) ||
		/^(market|contract|player|search)\./.test(fact.type) ||
		fact.type === "career.dayReached" ||
		fact.type === "career.offerAccepted" ||
		fact.type === "career.sacked",
	"career.overview": (fact) =>
		newSeason(fact) ||
		careerFact(fact) ||
		fact.type.startsWith("player.") ||
		// Whoever signs again was not extended by himself any more.
		fact.type === "contract.renewed" ||
		// It tells who of the squad became a resident.
		rosterFact(fact),
	"career.offers": (fact) => newSeason(fact) || careerFact(fact),
	"career.finances": (fact) =>
		newSeason(fact) ||
		careerFact(fact) ||
		fact.type.startsWith("finance.") ||
		fact.type === "contract.renewed" ||
		// An offer holds its money until it is answered.
		fact.type.startsWith("market.") ||
		// Free people sign without moving money.
		fact.type === "staff.signed" ||
		rosterFact(fact),
	"career.clubFans": (fact) =>
		newSeason(fact) || careerFact(fact) || fact.type.startsWith("finance."),
	// Days, deals and posts all count, and little else tells a fact.
	"career.dilemma": anyFact,
	"career.promises": anyFact,
	"market.overview": anyFact,
	"market.players": anyFact,
	"market.staff": anyFact,
	"market.appraisal": anyFact,
	"market.outlook": anyFact,
	"market.opening": anyFact,
	"market.opinions": anyFact,
	"market.quote": anyFact,
	"market.searches": anyFact,
	"market.negotiations": anyFact,
	"market.director": anyFact,
	"career.waitingMail": anyFact,
	"career.keptMail": anyFact,
	"market.closed": anyFact,
	"market.moves": anyFact,
	"career.manager": (fact) => newSeason(fact) || careerFact(fact),
	"career.managerNews": (fact) => newSeason(fact) || careerFact(fact),
	// The notice also follows whom the user negotiates with.
	"career.news": anyFact,
	"career.newsSeason": anyFact,
	"competition.standings": careerFact,
	"team.profile": profileFact,
	// These keys also outlive the game or season shown by their last reader.
	"match.preview": previewFact,
	"match.plan": (fact) =>
		fact.type === "game.started" || fact.type === "draft.rolesAssigned",
	"competition.draw": newSeason,
	// Fixture ids repeat across seasons within the same career session.
	"season.seriesSummary": newSeason,
	"season.matchView": newSeason,
	"career.headToHead": (fact) =>
		newSeason(fact) ||
		fact.type === "career.offerAccepted" ||
		fact.type === "competition.seriesRecorded",
	"career.trajectory": (fact) => newSeason(fact) || careerFact(fact),
	// Each series can make a year one as a starter, which counts too.
	"career.playerHonours": profileFact,
	"career.titles": profileFact,
	"career.history": profileFact,
	// Whoever comes or goes changes a squad, a coach or a club too.
	"career.playerCareer": pastFact,
	"career.teamHistory": pastFact,
};

export const rosterFact = (fact: CoreFact) =>
	PLAYER_MOVE_FACTS.some((type) => type === fact.type);

/** Who plays where, and how good he is: a preseason makes everyone older. */
const squadFact = (fact: CoreFact) =>
	rosterFact(fact) || fact.type === "players.developed";

const careerRules: typeof sharedRules = {
	...sharedRules,
	"series.options": squadFact,
	"content.database": (fact) =>
		newSeason(fact) ||
		fact.type === "career.sacked" ||
		squadFact(fact) ||
		fact.type.startsWith("staff.") ||
		// The club that is left gets its AI's posts back.
		fact.type === "career.offerAccepted",
	"team.profile": (fact) => profileFact(fact) || squadFact(fact),
	"match.preview": (fact) =>
		previewFact(fact) || squadFact(fact) || fact.type.startsWith("staff."),
};

function useQueryRules() {
	const career = useCareerSession();
	return (query: CoreQueryOf<QueryKind>) =>
		(career?.session === query.sessionId ? careerRules : sharedRules)[
			query.kind
		];
}

/**
 * Reads several views of the core at once, for a list whose length is not
 * fixed (one query per game, say). Only views with a shared rule react to facts.
 */
export function useCoreQueries<K extends QueryKind>(
	queries: readonly CoreQueryOf<K>[],
) {
	const core = useCore();
	const ruleFor = useQueryRules();
	return useQueries({
		queries: queries.map((query) => ({
			...NO_RETRY,
			queryKey: queryKeyOf(query),
			meta: { affectedBy: ruleFor(query) },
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
 * Reads a view of the core. It is fetched again when a fact for which
 * `affectedBy` is true arrives (plan 04, R2), and every `pollWhile` ms while
 * it says so of the view, for what the core does after it answers (#1367).
 */
export function useCoreQuery<K extends QueryKind>(
	query: CoreQueryOf<K>,
	options: {
		affectedBy: (fact: CoreFact) => boolean;
		enabled?: boolean;
		pollWhile?: (view: QueryViews[K] | undefined) => number | false;
		/** Keeps the last answer while the one of other params arrives. */
		keepPrevious?: boolean;
	},
) {
	const core = useCore();
	const ruleFor = useQueryRules();
	const shared = ruleFor(query);
	const { affectedBy } = options;
	return useQuery<QueryViews[K], CoreRequestError>({
		...NO_RETRY,
		queryKey: queryKeyOf(query),
		meta: {
			affectedBy: shared
				? (fact) => shared(fact) || affectedBy(fact)
				: affectedBy,
		} satisfies CoreQueryMeta,
		queryFn: async () => {
			const result = await core.query(query);
			if (!result.ok) throw new CoreRequestError(result.error);
			return result.view as QueryViews[K];
		},
		enabled: options.enabled ?? true,
		...(options.keepPrevious && { placeholderData: keepPreviousData }),
		refetchInterval: (state) => options.pollWhile?.(state.state.data) ?? false,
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

/** Opens a session with a clean query cache for its id. */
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

type ExportFailure = (typeof EXPORT_FAILURES)[number];

/** Why the disk refused a career file, for the errors that say it (plan 28). */
function reasonOf({ code, params }: CoreError) {
	if (code === "save-failed") return reasonKey(params.reason);
	if (code === "career-unreadable")
		return `careers.unreadable.reason.${diskReason(params.reason)}` as const;
	if (
		code === "export-failed" &&
		EXPORT_FAILURES.includes(params.reason as ExportFailure)
	)
		return `exportFailed.reason.${params.reason as ExportFailure}` as const;
	return undefined;
}

const DIRECTOR_REFUSALS: readonly DirectorRefusal[] = [
	"noDirector",
	"ownContract",
	"alreadyStarted",
	"noFigure",
	"maxSalary",
	"years",
	"maxFee",
];

/** Why the sporting director starts nothing, which says it all (plan 30). */
function directorRefusal({ code, params }: CoreError) {
	const reason =
		code === "wrong-action" &&
		DIRECTOR_REFUSALS.find((known) => known === params.reason);
	return reason ? (`errors.director.${reason}` as const) : undefined;
}

/** The translated text of a core error (plan 04, R3), with its reason. */
export function CoreErrorMessage({ error }: { error?: Error | undefined }) {
	const { t } = useTranslation();
	const coreError = error instanceof CoreRequestError ? error.error : undefined;
	if (!coreError) return <p role="alert">{t("errors.internal-error")}</p>;

	const refusal = directorRefusal(coreError);
	if (refusal) return <p role="alert">{t(refusal)}</p>;
	const reason = reasonOf(coreError);
	const message = t(`errors.${coreError.code}`, coreError.params);
	return <p role="alert">{reason ? `${message} ${t(reason)}` : message}</p>;
}
