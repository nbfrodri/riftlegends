import {
	type Catalog,
	type CommandCatalog,
	type CommandOf,
	type CoreError,
	encodeFact,
	type PayloadOf,
	type QueryCatalog,
	type QueryOf,
	type QueryViews,
	type Response,
} from "@rift-legends/contracts";

/** A fact as a handler emits it; the dispatcher adds its position. */
export type Emitted = { readonly type: string } & Record<string, unknown>;
export type Fact = Emitted & { readonly position: number };

export type Outcome<S> =
	| { ok: true; state: S; facts: readonly Emitted[] }
	| { ok: false; error: CoreError };

export type CommandHandler<S, P = unknown> = (
	state: S,
	payload: P,
) => Outcome<S>;

/** What a query handler returns to answer with an error instead of a view. */
export class QueryRejection {
	constructor(readonly error: CoreError) {}
}

type QueryHandler<S, P = unknown, V = unknown> = (
	state: S,
	params: P,
) => V | QueryRejection;

/**
 * A view as a handler may build it: read-only all the way down. It crosses
 * the IPC as a copy, so the renderer gets it mutable.
 */
type Frozen<T> = T extends object
	? { readonly [K in keyof T]: Frozen<T[K]> }
	: T;

/** One handler per kind of the catalog, with the payload its schema infers. */
type CommandHandlers<S, C extends Catalog> = {
	readonly [K in keyof C]: CommandHandler<S, PayloadOf<C, K>>;
};

/** A kind without a view answers `never`, so its handler does not compile. */
type ViewOf<V, K> = K extends keyof V ? V[K] : never;

type QueryHandlers<S, C extends Catalog, V> = {
	readonly [K in keyof C]: QueryHandler<
		S,
		PayloadOf<C, K>,
		Frozen<ViewOf<V, K>>
	>;
};

/** `H` with every key that `C` does not declare forbidden. */
type Exactly<H, C> = H & { readonly [K in Exclude<keyof H, keyof C>]: never };

export interface Session<S> {
	readonly id: number;
	/** Position the next fact will take. */
	readonly position: number;
	readonly state: S;
	/** The last applied command, to answer a retry without applying it twice. */
	readonly last?: {
		readonly expectedPosition: number;
		readonly key: string;
		readonly facts: readonly Fact[];
	};
}

export const openSession = <S>(id: number, state: S): Session<S> => ({
	id,
	position: 0,
	state,
});

const fail = (error: CoreError) => ({ ok: false as const, error });

/** Runs the commands and queries of its catalogs on sessions of state `S`. */
export interface Dispatcher<
	S,
	CC extends Catalog,
	QC extends Catalog,
	V = QueryViews,
> {
	readonly catalogs: {
		readonly commands: CommandCatalog<CC>;
		readonly queries: QueryCatalog<QC>;
	};
	/** The handler of each kind, by kind, so another module can compose them. */
	readonly handlers: {
		readonly commands: CommandHandlers<S, CC>;
		readonly queries: QueryHandlers<S, QC, V>;
	};
	handle(
		session: Session<S>,
		command: CommandOf<CC>,
	): { session: Session<S>; response: Response<Fact> };
	query(
		session: Session<S>,
		request: QueryOf<QC>,
	): { ok: true; view: ViewOf<V, keyof QC> } | { ok: false; error: CoreError };
}

/** The answer to a retry or to a command for another position. */
function answerWithoutRunning<S>(
	{ last, position }: Session<S>,
	expectedPosition: number,
	key: string,
): Response<Fact> | undefined {
	const isLast = expectedPosition === last?.expectedPosition;
	// A retry after a lost response: answer it, do not apply it again.
	if (isLast && last.key === key)
		return { ok: true, position, facts: [...last.facts] };
	if (isLast || expectedPosition !== position)
		return fail({ code: "stale-position", params: { expected: position } });
	return undefined;
}

/**
 * Runs commands and queries against a session. It is pure: it never mutates
 * the session it gets, and a rejected command returns that same session.
 *
 * Takes the state first (`createDispatcher<State>()`) and then the catalogs
 * with a handler for each of their kinds: no kind without its handler and no
 * handler without its kind. `V` maps each query to the view it answers.
 */
export const createDispatcher =
	<S, V = QueryViews>() =>
	<
		CC extends Catalog,
		QC extends Catalog,
		HC extends CommandHandlers<S, CC>,
		HQ extends QueryHandlers<S, QC, V>,
	>(
		catalogs: {
			readonly commands: CommandCatalog<CC>;
			readonly queries: QueryCatalog<QC>;
		},
		handlers: {
			readonly commands: Exactly<HC, CC>;
			readonly queries: Exactly<HQ, QC>;
		},
	): Dispatcher<S, CC, QC, V> => {
		// The envelope's kind is in the catalog, so its handler exists; the
		// payload is the one that kind's schema gave.
		const commands: Readonly<Record<string, CommandHandler<S, never>>> =
			handlers.commands;
		const queries: Readonly<Record<string, QueryHandler<S, never>>> =
			handlers.queries;

		const handle: Dispatcher<S, CC, QC, V>["handle"] = (session, command) => {
			const reject = (error: CoreError) => ({
				session,
				response: fail(error),
			});
			if (command.sessionId !== session.id) {
				return reject({
					code: "unknown-session",
					params: { sessionId: command.sessionId },
				});
			}
			const key = encodeFact({ kind: command.kind, payload: command.payload });
			const answer = answerWithoutRunning(
				session,
				command.expectedPosition,
				key,
			);
			if (answer) return { session, response: answer };

			const handler = commands[command.kind] as CommandHandler<S, unknown>;
			const outcome = handler(session.state, command.payload);
			if (!outcome.ok) return reject(outcome.error);
			if (outcome.facts.length === 0) {
				throw new Error(`Command ${command.kind} was accepted without facts`);
			}

			const facts = outcome.facts.map((fact, index) => ({
				...fact,
				position: session.position + index,
			}));
			const position = session.position + facts.length;
			return {
				session: {
					id: session.id,
					position,
					state: outcome.state,
					last: { expectedPosition: command.expectedPosition, key, facts },
				},
				response: { ok: true, position, facts },
			};
		};

		const query: Dispatcher<S, CC, QC, V>["query"] = (session, request) => {
			if (request.sessionId !== session.id) {
				return fail({
					code: "unknown-session",
					params: { sessionId: request.sessionId },
				});
			}
			const handler = queries[request.kind] as QueryHandler<
				S,
				unknown,
				ViewOf<V, keyof QC>
			>;
			const view = handler(session.state, request.params);
			return view instanceof QueryRejection
				? fail(view.error)
				: { ok: true, view };
		};

		return { catalogs, handlers, handle, query };
	};
