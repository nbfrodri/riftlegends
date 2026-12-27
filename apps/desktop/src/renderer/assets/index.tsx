import type {
	AssetStatus,
	CachedItems,
	ChampionCatalog,
} from "@rift-legends/contracts";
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
import type { AssetsApi } from "../../shared/bridge";

interface AssetsState {
	/** Undefined until the first answer from main. */
	status: AssetStatus | undefined;
	/** True while the last settled state was `ready`: the protocol serves files. */
	ready: boolean;
	sync(): void;
	/** Team id to the `rift-asset://` URL of its downloaded logo. */
	teamLogos: Readonly<Record<string, string>>;
	playerPhotos: Readonly<Record<string, string>>;
	leagueLogos: Readonly<Record<string, string>>;
	/** The verified champion catalog (names in ES and EN), or null without one. */
	champions: ChampionCatalog | null;
	/** The active patch's real items (#1527): names and whether the icon is cached. */
	items: Readonly<CachedItems>;
	catalogPending: boolean;
	/** The verified official draft sounds (#472). */
	sounds: AssetsApi["sounds"];
	/** Bytes the cache takes on disk, or null if it cannot be measured. */
	size: AssetsApi["size"];
	/** Deletes the cache and downloads it again (plan 32, C3). */
	clear(): void;
	/** How many times the cache was cleared: the loading screen shows again. */
	clears: number;
}

const AssetsContext = createContext<AssetsState | null>(null);

// Main sends progress but no "done" event: while syncing, ask again.
const pollMs = 1000;

/** Read on mount, before the catalog arrives, and again after each sync. */
function useImages(
	load: AssetsApi["teamLogos"],
	subscribe: AssetsApi["subscribeTeamLogos"],
) {
	const [images, setImages] = useState<Record<string, string>>({});
	const request = useRef(0);
	useEffect(() => {
		const read = () => {
			const current = ++request.current;
			load().then(
				(next) => {
					if (current !== request.current) return;
					setImages((previous) => {
						const ids = Object.keys(next);
						return ids.length === Object.keys(previous).length &&
							ids.every((id) => previous[id] === next[id])
							? previous
							: next;
					});
				},
				() => undefined,
			);
		};
		const unsubscribe = subscribe(read);
		read();
		return () => {
			request.current++;
			unsubscribe();
		};
	}, [load, subscribe]);
	const clear = useCallback(() => {
		request.current++;
		setImages({});
	}, []);
	return [images, clear] as const;
}

/** Follows the asset cache; the app passes `window.riftlegends.assets`. */
export function AssetsProvider(props: { api: AssetsApi; children: ReactNode }) {
	const { api } = props;
	const [status, setStatus] = useState<AssetStatus>();
	const [ready, setReady] = useState(false);
	const [teamLogos, clearTeams] = useImages(
		api.teamLogos,
		api.subscribeTeamLogos,
	);
	const [leagueLogos, clearLeagues] = useImages(
		api.leagueLogos,
		api.subscribeTeamLogos,
	);
	const [playerPhotos, clearPhotos] = useImages(
		api.playerPhotos,
		api.subscribePlayerPhotos,
	);
	const [items, setItems] = useState<CachedItems>({});
	const [catalog, setCatalog] = useState<{
		source: AssetStatus | string;
		champions: ChampionCatalog | null;
	}>();
	const source =
		status?.state === "ready"
			? status
			: status?.state === "syncing"
				? status.progress.cachedVersion
				: undefined;
	const champions =
		source && catalog?.source !== source ? null : (catalog?.champions ?? null);
	const mounted = useRef(true);

	const settle = useCallback((next: AssetStatus) => {
		if (!mounted.current) return;
		setStatus(next);
		if (next.state !== "syncing") setReady(next.state === "ready");
		else if (next.progress.cachedVersion) setReady(true);
	}, []);

	const refresh = useCallback(() => {
		api.status().then(settle, () => settle({ state: "error" }));
	}, [api, settle]);

	useEffect(() => {
		mounted.current = true;
		const unsubscribe = api.subscribe((progress) =>
			settle({ state: "syncing", progress }),
		);
		refresh();
		return () => {
			mounted.current = false;
			unsubscribe();
		};
	}, [api, refresh, settle]);

	useEffect(() => {
		if (status?.state !== "syncing") return;
		const timer = setTimeout(refresh, pollMs);
		return () => clearTimeout(timer);
	}, [status, refresh]);

	const sync = useCallback(() => {
		settle({ state: "syncing", progress: { completed: 0, total: 0 } });
		api.sync().then(settle, () => settle({ state: "error" }));
	}, [api, settle]);

	const [clears, setClears] = useState(0);
	const clear = useCallback(() => {
		const restart = () => {
			if (!mounted.current) return;
			// Logos and photos are gone; the kept catalog (#748) is read again.
			setCatalog(undefined);
			clearTeams();
			clearPhotos();
			clearLeagues();
			setItems({});
			setClears((count) => count + 1);
			// Even a failed clear may have deleted part of it: download again.
			sync();
		};
		api.clear().then(restart, restart);
	}, [api, sync, clearTeams, clearLeagues, clearPhotos]);

	useEffect(() => {
		if (!source) return;
		let current = true;
		api.champions().then(
			(champions) => current && setCatalog({ source, champions }),
			() => current && setCatalog({ source, champions: null }),
		);
		// Read again with the catalog: a sync may have just completed them.
		api.items().then(
			(cached) => current && setItems(cached),
			() => undefined,
		);
		return () => {
			current = false;
		};
	}, [api, source]);

	const catalogPending = !!source && catalog?.source !== source;
	const value = useMemo(
		() => ({
			status,
			ready,
			sync,
			teamLogos,
			leagueLogos,
			champions,
			items,
			playerPhotos,
			catalogPending,
			sounds: api.sounds,
			size: api.size,
			clear,
			clears,
		}),
		[
			api,
			status,
			ready,
			sync,
			teamLogos,
			leagueLogos,
			champions,
			items,
			playerPhotos,
			catalogPending,
			clear,
			clears,
		],
	);
	return <AssetsContext value={value}>{props.children}</AssetsContext>;
}

/** The asset cache, or null outside an `AssetsProvider` (then there is no cache). */
export function useOptionalAssets() {
	return use(AssetsContext);
}

export function useAssets() {
	const assets = use(AssetsContext);
	if (!assets) throw new Error("useAssets needs an AssetsProvider");
	return assets;
}

/**
 * The `rift-asset://` URL of a cached file, or undefined while the cache is
 * not ready (and outside an `AssetsProvider`), so callers fall back to their
 * own art.
 */
export function useAssetSrc(source: "cdragon", path: string) {
	const assets = use(AssetsContext);
	return assets?.ready ? `rift-asset://${source}/${path}` : undefined;
}

/**
 * The `rift-asset://` URL of a team's downloaded logo, or undefined when it has
 * none (or outside an `AssetsProvider`), so callers fall back to their own crest.
 */
export function useTeamLogoSrc(teamId: string): string | undefined {
	const logos = use(AssetsContext)?.teamLogos;
	return logos && Object.hasOwn(logos, teamId) ? logos[teamId] : undefined;
}

/** The photo of a person by their id, or undefined when they have none. */
export function usePlayerPhotos(): (id: string) => string | undefined {
	const photos = use(AssetsContext)?.playerPhotos;
	return (id) => (photos && Object.hasOwn(photos, id) ? photos[id] : undefined);
}

export function useLeagueLogoSrc(id: string): string | undefined {
	const logos = use(AssetsContext)?.leagueLogos;
	return logos && Object.hasOwn(logos, id) ? logos[id] : undefined;
}
