import type { z } from "zod";
import type {
	careerSessionCommands,
	careerSessionQueries,
} from "./career/index";
import type {
	competitionCommands,
	competitionQueries,
} from "./competition/index";
import type { debugCommands, debugQueries } from "./debug";
import type { draftCommands, draftQueries } from "./draft/index";
import type { Catalog, CONTRACT_VERSION } from "./envelope";
import type { oddsQueries } from "./odds";
import type { QueryViews } from "./query-views";

/** The catalogs of each module a session can be opened for (plan 13, P2). */
export interface ModuleCatalogs {
	quick: {
		commands: (typeof draftCommands)["kinds"];
		queries: (typeof draftQueries)["kinds"] & (typeof oddsQueries)["kinds"];
	};
	season: {
		commands: (typeof competitionCommands)["kinds"];
		queries: (typeof competitionQueries)["kinds"] &
			(typeof oddsQueries)["kinds"];
	};
	career: {
		commands: (typeof careerSessionCommands)["kinds"];
		queries: (typeof careerSessionQueries)["kinds"] &
			(typeof oddsQueries)["kinds"];
	};
	debug: {
		commands: (typeof debugCommands)["kinds"];
		queries: (typeof debugQueries)["kinds"];
	};
}

/**
 * What a session is opened for: every message of the session goes to that
 * module and its kinds are looked up only in its catalogs (plan 13, P2).
 */
export type CoreModule = keyof ModuleCatalogs;

type Kinds<C extends Catalog> = keyof C & string;
type CommandsOf<M extends CoreModule> = ModuleCatalogs[M]["commands"];

/** The payload of `kind` as a sender writes it, before its schema's defaults. */
type CommandPayload<
	M extends CoreModule,
	K extends Kinds<CommandsOf<M>>,
> = z.input<CommandsOf<M>[K]>;

/** A command for a session of `M`, as the renderer sends it (plan 13, T4). */
export type CommandRequest<M extends CoreModule> = {
	[K in Kinds<CommandsOf<M>>]: {
		readonly v: typeof CONTRACT_VERSION;
		readonly kind: K;
		readonly sessionId: number;
		readonly expectedPosition: number;
		readonly payload: CommandPayload<M, K>;
	};
}[Kinds<CommandsOf<M>>];

export type QueryKind = keyof QueryViews;

/** The params of `kind`, as a sender writes them, in any catalog that has it. */
export type QueryParams<K extends QueryKind> = {
	[M in CoreModule]: K extends keyof ModuleCatalogs[M]["queries"]
		? z.input<ModuleCatalogs[M]["queries"][K]>
		: never;
}[CoreModule];
