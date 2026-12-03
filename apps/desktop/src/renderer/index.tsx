import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { I18nextProvider } from "react-i18next";
import { initPalette } from "./accessibility/palette";
import { initReduceMotion } from "./accessibility/reduce-motion";
import { AssetsProvider } from "./assets";
import { CareersProvider } from "./careers/careers";
import { CoreProvider } from "./core";
import { CoreProbe } from "./core/probe";
import { initGameCursor } from "./cursor/settings";
import { connectDisplaySettings } from "./display/display-store";
import { initialLocale } from "./language";
import { createAppRouter } from "./router";
import { startMusic } from "./sound";
import { ButtonClickSound } from "./sound/button-click";
import { WindowFrame } from "./title-bar";

// Set by main only in the E2E runs of plan 04.
const probe =
	new URLSearchParams(window.location.search).get("probe") === "core";

async function start(root: HTMLElement) {
	initGameCursor();
	initPalette();
	initReduceMotion();
	connectDisplaySettings(window.riftlegends.settings);
	startMusic();
	const locale = await initialLocale(() => window.riftlegends.systemLocale());
	const i18n = await createI18n(locale);
	document.documentElement.lang = i18n.language;
	createRoot(root).render(
		<I18nextProvider i18n={i18n}>
			<QueryClientProvider client={new QueryClient()}>
				<CoreProvider api={window.riftlegends.core}>
					<CareersProvider api={window.riftlegends.careers}>
						<AssetsProvider api={window.riftlegends.assets}>
							<ButtonClickSound />
							<TooltipProvider>
								<WindowFrame controls={window.riftlegends.window}>
									{probe && <CoreProbe />}
									<RouterProvider router={createAppRouter()} />
								</WindowFrame>
							</TooltipProvider>
						</AssetsProvider>
					</CareersProvider>
				</CoreProvider>
			</QueryClientProvider>
		</I18nextProvider>,
	);
}

const root = document.getElementById("root");
if (root) void start(root);
