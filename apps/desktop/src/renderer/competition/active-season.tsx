import { createContext, type ReactNode, use } from "react";
import { useCareerSession } from "../careers/career-session";
import type { CoreRequestError } from "../core";
import { type SeasonHandle, useExhibitionSeason } from "./season";

// The season the competition screens read: the exhibition season of
// Sandbox by default, the tournament of «Torneo» (plan 31, U10) or the season
// of a career (plan 14, K1), which show the same hub, standings, schedule and
// series.

/** Where the screens of a season open each other. */
export interface SeasonRoutes {
	/** The competitions, where «Volver» goes without history. */
	readonly home: "/sandbox" | "/carrera/competicion";
	readonly competition:
		| "/sandbox/$competition"
		| "/carrera/competicion/$competition";
	readonly series:
		| "/sandbox/serie/$series"
		| "/torneo/serie/$series"
		| "/carrera/serie/$series";
	readonly team: "/sandbox/equipo/$team" | "/carrera/equipo/$team";
}

const sandboxRoutes: SeasonRoutes = {
	home: "/sandbox",
	competition: "/sandbox/$competition",
	series: "/sandbox/serie/$series",
	team: "/sandbox/equipo/$team",
};

/** The tournament opens its series under /torneo; the rest as in Sandbox. */
export const tournamentRoutes: SeasonRoutes = {
	...sandboxRoutes,
	series: "/torneo/serie/$series",
};

export const careerRoutes: SeasonRoutes = {
	home: "/carrera/competicion",
	competition: "/carrera/competicion/$competition",
	series: "/carrera/serie/$series",
	team: "/carrera/equipo/$team",
};

export interface SeasonScope {
	readonly season: SeasonHandle;
	readonly routes: SeasonRoutes;
	/** The user's team: it goes on the left of its series (#1499). */
	readonly mine?: string | undefined;
}

const ScopeContext = createContext<SeasonScope | null>(null);

/** Makes the screens below read `scope.season` instead of the exhibition season. */
export function SeasonScopeProvider(props: {
	scope: SeasonScope;
	children: ReactNode;
}) {
	return <ScopeContext value={props.scope}>{props.children}</ScopeContext>;
}

export interface ActiveSeason {
	readonly data: SeasonHandle | undefined;
	readonly error: CoreRequestError | null;
	readonly routes: SeasonRoutes;
	/** The user's team, if the season has one. */
	readonly mine?: string | undefined;
	/** Throws the exhibition season away; a scoped season has none. */
	readonly restart?: () => void;
}

/** The user's club in a career; none outside one or while they have no club. */
export function useCareerClub(): string | undefined {
	const career = useCareerSession();
	const scope = use(ScopeContext);
	return career ? scope?.mine : undefined;
}

/** The season in scope; the exhibition season, created on first use, without one. */
export function useActiveSeason(): ActiveSeason {
	const scope = use(ScopeContext);
	const exhibition = useExhibitionSeason(scope === null);
	return scope
		? {
				data: scope.season,
				error: null,
				routes: scope.routes,
				mine: scope.mine,
			}
		: {
				data: exhibition.data,
				error: exhibition.error,
				routes: sandboxRoutes,
				restart: exhibition.restart,
			};
}
