import { createI18n } from "@rift-legends/i18n";
import { TooltipProvider } from "@rift-legends/ui-kit/components/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { I18nextProvider } from "react-i18next";
import { vi } from "vitest";
import { createCoreHost } from "../src/core-host/host";
import { CareersProvider } from "../src/renderer/careers/careers";
import { CoreProvider } from "../src/renderer/core";
import type {
	CareersApi,
	CoreApi,
	CoreCommand,
	CoreFact,
} from "../src/shared/bridge";

type Send = CoreApi["send"];

/**
 * The game's real core host behind the renderer's `CoreApi`, as the utility
 * process runs it. `around` can delay a command or change it.
 */
export function hostCore(
	around: (
		command: CoreCommand,
		send: (changed?: CoreCommand) => ReturnType<Send>,
	) => ReturnType<Send> = (_command, send) => send(),
	host: Pick<ReturnType<typeof createCoreHost>, "receive"> = createCoreHost(),
) {
	const listeners = new Set<(facts: readonly CoreFact[]) => void>();
	let id = 0;
	const receive = (message: object) =>
		host.receive({ id: ++id, ...message }).result as never;
	const api = {
		open: vi.fn(async (module) => receive({ op: "open", module })),
		send: vi.fn((command: CoreCommand) =>
			around(command, async (changed = command) =>
				receive({ op: "send", body: JSON.stringify(changed) }),
			).then((result) => {
				if (result.ok) for (const listener of listeners) listener(result.facts);
				return result;
			}),
		),
		query: vi.fn(async (query) =>
			receive({ op: "query", body: JSON.stringify(query) }),
		),
		subscribe: (listener: (facts: readonly CoreFact[]) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
	} satisfies CoreApi;
	return api;
}

/** A career library with no careers. */
export const noCareers = (): CareersApi => ({
	list: vi.fn(async () => ({ ok: true as const, careers: [] })),
	remove: vi.fn(async (id: string) => ({
		ok: false as const,
		error: { code: "unknown-career" as const, params: { id } },
	})),
});

/**
 * Renders `ui` against `api`, with the fictional content unless told
 * otherwise (the test seam), and `careers` as the career library.
 */
export async function renderWithCore(
	ui: ReactElement,
	api: CoreApi,
	locale = "en-US",
	content: "fictional" | "real" = "fictional",
	careers: CareersApi = noCareers(),
) {
	window.history.replaceState(
		null,
		"",
		content === "fictional" ? "?content=fictional" : "/",
	);
	const i18n = await createI18n(locale);
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	return render(
		<I18nextProvider i18n={i18n}>
			<QueryClientProvider client={client}>
				<TooltipProvider>
					<CoreProvider api={api}>
						<CareersProvider api={careers}>{ui}</CareersProvider>
					</CoreProvider>
				</TooltipProvider>
			</QueryClientProvider>
		</I18nextProvider>,
	);
}
