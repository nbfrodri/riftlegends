import type { ElectronApplication, Page } from "@playwright/test";
import { expect } from "./fixtures";

// #1490: the steps the loading screen of a career needs in the E2E and
// visual tests. Main's bridge (RIFT_E2E_CORE) holds `career.load` until the
// test lets it go, so the screen is seen without a race.

declare const riftCore: { send(body: string): Promise<unknown> };
declare const releaseCareerLoad: () => void;

/** What the core answered; `ok` is false for a refusal. */
interface CoreAnswer {
	ok: boolean;
}

/** The answer awaited of the next command that creates or opens a career. */
interface CareerEntryWatch {
	next?: Promise<CoreAnswer>;
	answered?: (answer: CoreAnswer) => void;
}

/** Main's globals, where the watch lives between two evaluations. */
type WithWatch = typeof globalThis & { careerEntry?: CareerEntryWatch };

/**
 * Runs `action` and waits for the core's answer to the `career.create` or
 * `career.load` it sends (#1540). That command writes the career's file on
 * the core's only thread, and on a shared CI runner the disk or the CPU can
 * hold it for seconds, so the test waits for the answer, not for a deadline,
 * and only then looks for Home. It throws if the core refuses. Needs main's
 * bridge (RIFT_E2E_CORE).
 */
export async function enterCareer(
	app: ElectronApplication,
	action: () => Promise<void>,
) {
	await app.evaluate(() => {
		const main = globalThis as WithWatch;
		let watch = main.careerEntry;
		if (!watch) {
			const entry: CareerEntryWatch = {};
			const send = riftCore.send.bind(riftCore);
			riftCore.send = async (body: string) => {
				const answer = await send(body);
				const { kind } = JSON.parse(body) as { kind: string };
				if (kind === "career.create" || kind === "career.load")
					entry.answered?.(answer as CoreAnswer);
				return answer;
			};
			main.careerEntry = entry;
			watch = entry;
		}
		const entry = watch;
		entry.next = new Promise((resolve) => {
			entry.answered = resolve;
		});
	});
	await action();
	const answer = await app.evaluate(
		() => (globalThis as WithWatch).careerEntry?.next,
	);
	if (!answer?.ok)
		throw new Error(
			`The core did not enter the career: ${JSON.stringify(answer)}`,
		);
}

/** Holds the next `career.load` the renderer sends, until it is released. */
export async function holdCareerLoad(app: ElectronApplication) {
	await app.evaluate(() => {
		const send = riftCore.send.bind(riftCore);
		let release = () => {};
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		Object.assign(globalThis, { releaseCareerLoad: release });
		riftCore.send = async (body: string) => {
			if ((JSON.parse(body) as { kind: string }).kind === "career.load")
				await held;
			return send(body);
		};
	});
	return () => app.evaluate(() => releaseCareerLoad());
}

/** Creates a career from the main menu and goes back to the menu. */
export async function careerInMenu(
	app: ElectronApplication,
	page: Page,
	name: string,
) {
	const tile = page
		.getByRole("navigation", { name: "Menú principal" })
		.getByRole("region", { name: "Carrera" });
	await tile.getByRole("button", { name: "Nueva" }).click();
	await page.getByRole("button", { name: "Siguiente" }).click();
	await page.getByRole("textbox", { name: "Nombre" }).fill(name);
	await enterCareer(app, () =>
		page.getByRole("button", { name: "Empezar" }).click(),
	);
	await expect(
		page.getByRole("heading", { name: "Inicio", level: 1 }),
	).toBeVisible();
	await page.getByRole("button", { name: "Menú principal" }).click();
	return tile.getByRole("button", { name: "Continuar" });
}
