import type { Locator, Page } from "@playwright/test";
import type { KeptMail } from "@rift-legends/contracts";
import { enterCareer } from "./career-entry-flow";
import { expectToFit } from "./fit";
import { expect, test } from "./fixtures";
import { editedCareer } from "./team-staff-flow";

// Plan 56, U1 (#2123): with more to read than fits, only its list scrolls.

/** The core as main reaches it, with RIFT_E2E_CORE. */
declare const riftCore: {
	query(body: string): Promise<{ ok: boolean; view: unknown }>;
};

const section = (page: Page, name: RegExp) =>
	page.getByRole("complementary").getByRole("button", { name });

/** Whether nothing of it is hidden above or below in the list it scrolls in. */
const isWhole = (button: Locator) =>
	button.evaluate((node) => {
		let list = node.parentElement;
		while (list && list.scrollHeight <= list.clientHeight)
			list = list.parentElement;
		if (!list || list === document.scrollingElement)
			throw new Error("its list does not scroll");
		const row = node.getBoundingClientRect();
		const box = list.getBoundingClientRect();
		return row.top >= box.top - 0.1 && row.bottom <= box.bottom + 0.1;
	});

/** A career with more mail than fits, waiting and to read, open in Correo. */
async function openFullMail(
	playwright: Parameters<typeof editedCareer>[0],
	profileDir: string,
) {
	const { app, page } = await editedCareer(
		playwright,
		{ profileDir, systemLocale: "es-ES" },
		() => {},
	);
	// Years of mail, without playing them.
	await app.evaluate(() => {
		const query = riftCore.query.bind(riftCore);
		riftCore.query = async (body) => {
			const answer = await query(body);
			const { kind } = JSON.parse(body);
			if (!answer.ok) return answer;
			if (kind === "career.waitingMail") {
				const view = Array.from({ length: 12 }, (_, at) => ({
					...{ kind: "bench", id: `waits-${at}`, offerId: `waits-${at}` },
					...{ club: "T1", day: 40 + at },
				}));
				return { ...answer, view };
			}
			if (kind !== "career.keptMail") return answer;
			const messages = Array.from({ length: 30 }, (_, at) => ({
				...{ kind: "bench", id: `kept-${at}`, position: 30 - at, news: null },
				...{ team: "Gen.G", year: 2026, day: 1 },
				...{ club: "T1", outcome: "declined" },
			}));
			const view = { ...(answer.view as KeptMail), messages, next: null };
			return { ...answer, view };
		};
	});
	// In again, as Home has read the mail already.
	await section(page, /^Menú principal$/).click();
	await enterCareer(app, () =>
		page
			.getByRole("region", { name: "Carrera", exact: true })
			.getByRole("button", { name: "Continuar", exact: true })
			.click(),
	);
	await page.setViewportSize({ width: 1280, height: 720 });
	await section(page, /^Correo/).click();
	const rowsOf = (name: string | RegExp) =>
		page.getByRole("list", { name }).getByRole("button");
	const [waiting, kept] = [rowsOf(/^Esperan/), rowsOf("Para leer")];
	await expect(waiting).toHaveCount(12);
	await expect(kept).toHaveCount(30);
	const message = page.getByRole("article").getByRole("button");
	return { app, page, waiting, kept, message };
}

test("a full mailbox scrolls in its lists and not in the page", async ({
	playwright,
}, info) => {
	const { app, page, waiting, kept, message } = await openFullMail(
		playwright,
		info.outputPath("profile"),
	);
	try {
		await expectToFit(page, message);
		for (const rows of [waiting, kept]) {
			await rows.last().scrollIntoViewIfNeeded();
			await expectToFit(page, message);
		}
	} finally {
		await app.close();
	}
});

test("the message that opens is seen whole in its list", async ({
	playwright,
}, info) => {
	const { app, page, waiting, kept, message } = await openFullMail(
		playwright,
		info.outputPath("profile"),
	);
	const isOpen = async (row: Locator) => {
		await expect(row).toHaveAttribute("aria-current", "true");
		await expect.poll(() => isWhole(row)).toBe(true);
		await expectToFit(page, message);
		await page.setViewportSize({ width: 1280, height: 720 });
	};
	try {
		// With the keyboard, on the first one that is cut or hidden.
		for (const rows of [waiting, kept]) {
			const seen = await Promise.all((await rows.all()).map(isWhole));
			const cut = rows.nth(seen.indexOf(false));
			await cut.evaluate((row: HTMLElement) =>
				row.focus({ preventScroll: true }),
			);
			expect(await isWhole(cut)).toBe(false);
			await page.keyboard.press("Enter");
			await isOpen(cut);
		}

		// From outside: back from the club of the last one.
		await kept.last().click();
		await message.click();
		await page.getByRole("button", { name: "Volver", exact: true }).click();
		await isOpen(kept.last());
	} finally {
		await app.close();
	}
});
