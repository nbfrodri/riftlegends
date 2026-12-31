import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import type { PlaywrightWorkerArgs } from "@playwright/test";
import { enterCareer } from "./career-entry-flow";
import { launchApp } from "./fixtures";

// Plan 22 (#2044): a fictional career whose last week, at the end of its
// season, tells three things of the user's club and the team of the week of its
// league; the week before is quiet.
// It is frozen, as the game exported it with SIM_VERSION 83: other rules never
// change what was played, and its ranking and news are told from its facts.

const FROZEN = join(__dirname, "careers/news.rlcareer");

interface Launch {
	profileDir: string;
	systemLocale: "es-ES" | "en-US";
	prepare?: (db: DatabaseSync) => void;
}

const NAMES = {
	"es-ES": { career: "Carrera", resume: "Continuar" },
	"en-US": { career: "Career", resume: "Continue" },
};

/** Leaves the frozen career in the profile, as if it had been played there. */
export function placeCareer(profileDir: string, prepare?: Launch["prepare"]) {
	const folder = join(profileDir, "careers");
	const loose = join(folder, "loose");
	mkdirSync(folder, { recursive: true });
	writeFileSync(loose, gunzipSync(readFileSync(FROZEN)));
	const db = new DatabaseSync(loose);
	let id: string;
	try {
		prepare?.(db);
		const row = db.prepare("SELECT state FROM state").get();
		id = JSON.parse(String(row?.state)).id;
	} finally {
		db.close();
	}
	renameSync(loose, join(folder, `${id}.sqlite`));
}

/** Opens the app on the frozen career, at its home. */
export async function careerWithNews(
	playwright: PlaywrightWorkerArgs["playwright"],
	{ profileDir, systemLocale, prepare }: Launch,
) {
	const says = NAMES[systemLocale];
	placeCareer(profileDir, prepare);
	const app = await launchApp(
		{ playwright },
		{ profileDir, systemLocale, env: { RIFT_E2E_CORE: "1" } },
	);
	const page = await app.firstWindow();
	const resume = () =>
		enterCareer(app, () =>
			page
				.getByRole("region", { name: says.career })
				.getByRole("button", { name: says.resume })
				.click(),
		);
	await resume();
	return { app, page, resume };
}
