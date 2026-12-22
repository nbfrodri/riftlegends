import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, test } from "vitest";
import { CoreProvider, createQueryClient, useCore } from "../src/renderer/core";
import type { CoreApi } from "../src/shared/bridge";
import { renderInLocale } from "./render-in-locale";

// Plan 28, G2 (#811): there is no «Save» button. When the core cannot write
// a command, a dialog says «Could not save» with the reason in words, from
// whichever screen sent it; the career stays as it was last saved.

afterEach(cleanup);

type Result = Awaited<ReturnType<CoreApi["send"]>>;

const saveFailed = (reason: string): Result => ({
	ok: false,
	error: { code: "save-failed", params: { reason } },
});

/** A core whose every command gets `result`. */
const answering = (result: Result): CoreApi => ({
	open: async () => ({ ok: true, sessionId: 1 }),
	send: async () => result,
	end: async () => ({ ok: true as const }),
	query: async () => ({ ok: true, view: null }),
	subscribe: () => () => {},
});

/** Any screen that sends a command through the core and shows what came back. */
function Sender() {
	const core = useCore();
	const [answer, setAnswer] = useState<string>();
	return (
		<>
			<button
				type="button"
				onClick={async () => {
					const result = await core.send({
						v: CONTRACT_VERSION,
						kind: "season.playDay",
						sessionId: 1,
						expectedPosition: 0,
						payload: { day: 0 },
					});
					setAnswer(result.ok ? "ok" : result.error.code);
				}}
			>
				Send
			</button>
			{answer && <output>{answer}</output>}
		</>
	);
}

async function send(result: Result, locale = "en-US") {
	await renderInLocale(
		<QueryClientProvider client={createQueryClient()}>
			<CoreProvider api={answering(result)}>
				<Sender />
			</CoreProvider>
		</QueryClientProvider>,
		locale,
	);
	const user = userEvent.setup();
	await user.click(screen.getByRole("button", { name: "Send" }));
	return user;
}

describe("a failed save (G2)", () => {
	test("opens «Could not save» with the reason, and the screen still gets the answer", async () => {
		const user = await send(saveFailed("disk-full"));
		const dialog = await screen.findByRole("alertdialog", {
			name: "Could not save",
		});
		expect(dialog.textContent).toContain("The disk is full.");
		expect(dialog.textContent).toContain(
			"The career stays as it was last saved",
		);
		// The dialog is modal, so the screen behind it is hidden meanwhile.
		expect(
			(await screen.findByRole("status", { hidden: true })).textContent,
		).toBe("save-failed");

		await user.click(within(dialog).getByRole("button", { name: "OK" }));
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	});

	// A native modal is in the top layer: what is outside it cannot be reached.
	test("opens over the dialog that sent the command, with the focus in it", async () => {
		const user = await send(saveFailed("disk-full"));
		const alert = await screen.findByRole("alertdialog");
		expect(alert.matches("dialog[open]")).toBe(true);
		const ok = within(alert).getByRole("button", { name: "OK" });
		await waitFor(() => expect(document.activeElement).toBe(ok));
		await user.keyboard("{Enter}");
		await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Send" }),
		);
	});

	test("says each reason in words, in Spanish too", async () => {
		await send(saveFailed("read-only"), "es-ES");
		const dialog = await screen.findByRole("alertdialog", {
			name: "No se pudo guardar",
		});
		expect(dialog.textContent).toContain(
			"No se puede escribir en la carpeta de las carreras.",
		);
		cleanup();

		await send(saveFailed("disk-error"));
		expect(
			(await screen.findByRole("alertdialog", { name: "Could not save" }))
				.textContent,
		).toContain("The disk failed while writing.");
	});

	test("does not open for other rejections or accepted commands", async () => {
		await send({
			ok: false,
			error: { code: "wrong-action", params: {} },
		});
		await screen.findByRole("status");
		cleanup();
		await send({ ok: true, position: 1, facts: [] });
		await screen.findByRole("status");
		expect(screen.queryByRole("alertdialog")).toBeNull();
	});
});
