import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CONTRACT_VERSION } from "@rift-legends/contracts";
import { expect, launchApp, test } from "./fixtures";

// «Cargar» (plan 28, #809): the facts of every row (game date, last opened
// and size) sit in the same three columns, spread across the space between
// the crest and name and the buttons, with the middle one at its centre. The
// damaged row's size lines up with the others.

declare const riftCore: {
	open(module: string): Promise<{ sessionId?: number }>;
	send(body: string): Promise<{ facts?: { type: string; id?: string }[] }>;
};

/** A damaged career's id: a file of the folder that is not a career. */
const BROKEN = "0b0e7c1e-2f43-4d3a-9a51-6f0e8f1c2d3b";

test("the facts of the rows share three columns centred between the name and the buttons", async ({
	playwright,
	// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: #1748
}, testInfo) => {
	const profileDir = testInfo.outputPath("profile");
	const seed = await launchApp(
		{ playwright },
		{ profileDir, systemLocale: "es-ES", env: { RIFT_E2E_CORE: "1" } },
	);
	let forge = "";
	try {
		await expect(
			(await seed.firstWindow()).getByRole("navigation"),
		).toBeVisible();
		for (const [name, team, ironman] of [
			["Forge 2026", "forge", false],
			["Shoal de hierro", "shoal", true],
		] as const) {
			const opened = await seed.evaluate(() => riftCore.open("career"));
			const created = await seed.evaluate(
				(_, body) => riftCore.send(body),
				JSON.stringify({
					v: CONTRACT_VERSION,
					sessionId: opened.sessionId,
					kind: "career.create",
					expectedPosition: 0,
					payload: { team, content: "fictional", seed: 5, name, ironman },
				}),
			);
			const id = created.facts?.find(({ type }) => type === "career.created")
				?.id as string;
			if (team === "forge") forge = id;
		}
	} finally {
		await seed.close();
	}
	// A damaged career with a copy: it shows «Restaurar copia».
	const careers = join(profileDir, "careers");
	writeFileSync(join(careers, `${BROKEN}.sqlite`), "not a career");
	mkdirSync(join(careers, "backups", BROKEN), { recursive: true });
	copyFileSync(
		join(careers, `${forge}.sqlite`),
		join(careers, "backups", BROKEN, "month-2026-01.sqlite"),
	);

	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale: "es-ES" },
	);
	try {
		const page = await app.firstWindow();
		await page
			.getByRole("navigation")
			.getByRole("region", { name: "Carrera" })
			.getByRole("button", { name: "Cargar" })
			.click();
		const list = page.getByRole("list", { name: "Carreras guardadas" });
		await expect(list.getByRole("listitem")).toHaveCount(3);

		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1920, height: 1080 },
		]) {
			await page.setViewportSize(size);
			const rows = await list.evaluate((ul) =>
				[...ul.querySelectorAll(":scope > li")].map((li) => {
					const box = (element: Element | null | undefined) => {
						const rect = element?.getBoundingClientRect();
						return rect ? { left: rect.left, right: rect.right } : null;
					};
					/** Where the text of a fact's value is drawn. */
					const text = (label: string) => {
						const dt = [...li.querySelectorAll("dt")].find(
							(term) => term.textContent === label,
						);
						const dd = dt?.nextElementSibling;
						if (!dd) return null;
						const range = document.createRange();
						range.selectNodeContents(dd);
						const rect = range.getBoundingClientRect();
						return (rect.left + rect.right) / 2;
					};
					const name = li.querySelector("p")?.parentElement;
					const buttons = li.querySelector("button")?.parentElement;
					return {
						name: box(name),
						buttons: box(
							buttons?.closest("li > *") === buttons
								? buttons
								: buttons?.parentElement,
						),
						gameDate: text("Fecha del juego"),
						lastOpened: text("Abierta por última vez"),
						size: text("Tamaño"),
					};
				}),
			);
			const [row0] = rows;
			if (!row0?.gameDate || !row0.lastOpened || !row0.size)
				throw new Error(`No facts: ${JSON.stringify(rows)}`);
			const first = {
				gameDate: row0.gameDate,
				lastOpened: row0.lastOpened,
				size: row0.size,
			};
			for (const row of rows) {
				// The same columns in every row, the damaged one too.
				for (const fact of ["gameDate", "lastOpened", "size"] as const)
					if (row[fact] !== null)
						expect(
							Math.abs((row[fact] as number) - first[fact]),
							fact,
						).toBeLessThanOrEqual(1);
				expect(row.size, "size").not.toBeNull();
				if (!row.name || !row.buttons) throw new Error("No name or buttons");
				// The middle column at the centre of the space between name and buttons.
				const middle = (row.name.right + row.buttons.left) / 2;
				expect(
					Math.abs(first.lastOpened - middle),
					`centre at ${size.width}`,
				).toBeLessThanOrEqual(2);
			}
			// The three columns are evenly spread.
			expect(
				Math.abs(
					first.lastOpened - first.gameDate - (first.size - first.lastOpened),
				),
			).toBeLessThanOrEqual(2);
		}
	} finally {
		await app.close();
	}
});
