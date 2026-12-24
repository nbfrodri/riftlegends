import type { CareerCopyStatus } from "@rift-legends/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useCopyFailedAlerts } from "../src/renderer/careers/home/alert-sources";
import { AlertList } from "../src/renderer/careers/home/alerts";
import { CoreProvider } from "../src/renderer/core";
import type { CoreApi } from "../src/shared/bridge";
import { renderInLocale } from "./render-in-locale";

// #1367, decided by the user (B4): when a monthly copy fails, Inicio says so
// with the reason in words, as «Could not save» does. The career goes on.

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

/** A core whose `career.copyStatus` answers each of `answers` in turn, then the last. */
const answering = (...answers: CareerCopyStatus[]) => {
	const query = vi.fn(async () => ({
		ok: true as const,
		view: answers.length > 1 ? answers.shift() : answers[0],
	}));
	const api: CoreApi = {
		open: async () => ({ ok: true, sessionId: 1 }),
		send: async () => ({ ok: true, position: 0, facts: [] }),
		end: async () => ({ ok: true }),
		query,
		subscribe: () => () => {},
	};
	return { api, query };
};

const Alerts = () => (
	<AlertList fallback={{ current: null }} alerts={useCopyFailedAlerts(1)} />
);

const show = (api: CoreApi, locale = "es-ES") =>
	renderInLocale(
		<QueryClientProvider client={new QueryClient()}>
			<CoreProvider api={api}>
				<p>Inicio</p>
				<Alerts />
			</CoreProvider>
		</QueryClientProvider>,
		locale,
	);

describe("a monthly copy that failed (#1367)", () => {
	test.each([
		[
			"disk-full",
			"es-ES",
			"No se pudo hacer la copia de este mes",
			"El disco está lleno.",
		],
		[
			"read-only",
			"en-US",
			"This month's copy could not be made",
			"The careers folder cannot be written.",
		],
	] as const)(
		"says why when it is %s (%s)",
		async (failed, locale, title, reason) => {
			await show(answering({ copying: false, failed }).api, locale);
			const notice = await screen.findByRole("status");
			expect(notice.textContent).toContain(title);
			expect(notice.textContent).toContain(reason);
			expect(notice.textContent).toContain(
				locale === "es-ES"
					? "La carrera se sigue guardando"
					: "The career is still saved",
			);
		},
	);

	test("says nothing while every copy is made", async () => {
		const { api, query } = answering({ copying: false, failed: null });
		await show(api);
		await vi.waitFor(() => expect(query).toHaveBeenCalled());
		expect(screen.queryByRole("status")).toBeNull();
		expect(screen.getByText("Inicio")).toBeTruthy();
	});

	test("asks again while a copy is being written, and tells once it failed", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const { api, query } = answering(
			{ copying: true, failed: null },
			{ copying: false, failed: "disk-error" },
		);
		await show(api);
		await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole("status")).toBeNull();

		await act(() => vi.advanceTimersByTimeAsync(1_000));

		expect((await screen.findByRole("status")).textContent).toContain(
			"El disco falló al escribir.",
		);
		// Once nothing is being written, it stops asking.
		await act(() => vi.advanceTimersByTimeAsync(5_000));
		expect(query).toHaveBeenCalledTimes(2);
	});
});
