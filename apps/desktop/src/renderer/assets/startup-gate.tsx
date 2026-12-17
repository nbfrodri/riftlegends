import { Button } from "@rift-legends/ui-kit/components/button";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import champions from "../../../../../packages/core/content/real/champions/champions.json";
import { appContent } from "../content-set";
import { useAssets } from ".";
import { Progress } from "./content-settings";

export function StartupGate({ children }: { children: ReactNode }) {
	const fictional = appContent() === "fictional";
	useHtmlSplash(fictional);
	return fictional ? children : <RealStartup>{children}</RealStartup>;
}

/**
 * index.html paints a copy of the startup screen before React mounts (#933).
 * It stays under this screen, so no frame is empty, and goes in the frame
 * where the app opens.
 */
function useHtmlSplash(open: boolean) {
	useLayoutEffect(() => {
		if (open) document.getElementById("startup-splash")?.remove();
	}, [open]);
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
function RealStartup({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	const {
		status,
		champions: catalog,
		catalogPending,
		sync,
		clears,
	} = useAssets();
	// Clearing the cache (plan 32, C3) shows this screen again.
	const [enteredAt, setEnteredAt] = useState<number>();
	const entered = enteredAt === clears;
	const enter = () => setEnteredAt(clears);
	const known = new Set(catalog?.map((c) => c.id));
	const playable = !!catalog && champions.every((c) => known.has(c.id));
	// Official assets are missing and could not be downloaded (offline): the
	// player decides to continue with the fallback art and sounds (#555).
	const fallback = status?.state === "ready" && status.incomplete === true;
	// Only a settled status opens the app. A progress event can arrive after the
	// "ready" answer (#570) and would otherwise pair a stale catalog with a status
	// that no longer says the cache is incomplete.
	const settled =
		status?.state === "ready" ||
		(status?.state === "syncing" && !!status.progress.cachedVersion);
	if (!entered && settled && playable && !fallback) enter();
	useHtmlSplash(entered);
	const notice = !entered && playable && fallback;
	const failure =
		!notice &&
		(status?.state === "missing" ||
			status?.state === "error" ||
			(status?.state === "ready" && !catalogPending));
	// The disk, not the network, refused the download (#1364).
	const disk = status?.state === "error" ? status.disk : undefined;
	return (
		<>
			{entered && children}
			<main
				hidden={entered}
				inert={entered}
				className="startup-screen absolute inset-x-0 top-8 bottom-0 z-10 grid place-items-center bg-canvas p-gutter"
			>
				<section className="w-full max-w-md border border-line bg-panel p-8">
					<div className="flex items-center gap-3">
						<img src="./mark.svg" alt="" width="54" height="48" />
						<h1 className="font-display text-3xl font-bold tracking-heading">
							{t("shell.title")}
						</h1>
					</div>
					<div className="mt-6 border-t border-line pt-5">
						<p role="status" className="font-semibold">
							{t(
								notice
									? "startup.offline"
									: disk
										? `settings.content.${disk}`
										: failure
											? "startup.connection"
											: status?.state === "syncing" && status.progress.total > 0
												? "settings.content.syncing"
												: "startup.loading",
							)}
						</p>
						{notice ? (
							<div className="mt-4 flex gap-3">
								<Button onClick={enter}>{t("startup.continue")}</Button>
								<Button variant="secondary" onClick={sync}>
									{t("settings.content.retry")}
								</Button>
							</div>
						) : failure ? (
							<Button className="mt-4" onClick={sync}>
								{t("settings.content.retry")}
							</Button>
						) : status?.state === "syncing" && status.progress.total > 0 ? (
							<Progress {...status.progress} />
						) : (
							<div
								role="progressbar"
								aria-label={t("startup.loading")}
								className="mt-3 h-1.5 overflow-hidden bg-line"
							>
								<div className="startup-progress h-full w-1/4 bg-action" />
							</div>
						)}
					</div>
				</section>
			</main>
		</>
	);
}
