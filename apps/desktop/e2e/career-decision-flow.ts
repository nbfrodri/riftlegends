import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	ElectronApplication,
	PlaywrightWorkerArgs,
} from "@playwright/test";
import type { OpenDilemma } from "@rift-legends/contracts";
import type { CoreBridge } from "../src/main/core-bridge";
import { careerSession } from "./career-session";
import { launchApp } from "./fixtures";
import { openSaved } from "./team-staff-flow";
import { installTestCache } from "./test-cache";

// Plan 55 (#2090): a career with real content whose board asks for a decision,
// «El reto», which the core opens on its own once a week is over. Only what
// makes it come is written in its file: a split better than asked.

declare const riftCore: CoreBridge;

interface Launch {
	profileDir: string;
	systemLocale: "es-ES" | "en-US";
	team?: string;
}

/** Its split went better than asked, whatever day the week ends. */
function meetTheObjective(file: string) {
	const db = new DatabaseSync(file);
	try {
		const { state } = db.prepare("SELECT state FROM state").get() ?? {};
		const career = JSON.parse(String(state));
		// Its days do not start over: they are counted from the year 1.
		const newYear =
			(Date.parse("2026-01-01") - Date.parse("0001-01-01")) / 86_400_000;
		// A career that has been asked nothing does not save it.
		career.dilemmas = {
			...{ open: null, promises: [], past: [], texts: {}, reserved: {} },
			events: Array.from({ length: 40 }, (_, day) => ({
				...{ kind: "objectiveMet", day: newYear + day, placement: 3 },
				asked: { target: "playoffs", playoffs: 6, teams: 10 },
			})),
		};
		db.prepare("UPDATE state SET state = ?").run(JSON.stringify(career));
	} finally {
		db.close();
	}
}

/** Opens the app on a career that has just been asked, at its home. */
export async function askedCareer(
	playwright: PlaywrightWorkerArgs["playwright"],
	{ profileDir, systemLocale, team = "KT Rolster" }: Launch,
) {
	await installTestCache(profileDir);
	const inCore = async <T>(
		run: (game: Awaited<ReturnType<typeof careerSession>>) => Promise<T>,
	) => {
		const app = await launchApp(
			{ playwright },
			{
				profileDir,
				systemLocale,
				env: { RIFT_E2E_CORE: "1", RIFT_E2E_CONTENT: "real" },
			},
		);
		try {
			await app.firstWindow();
			return await run(await careerSession(app));
		} finally {
			await app.close();
		}
	};
	const id = await inCore(async ({ send }) => {
		const facts = await send("career.create", {
			...{ team, content: "real", seed: 5, name: "Decisión", ironman: false },
		});
		return facts.find(({ type }) => type === "career.created")?.id;
	});
	meetTheObjective(join(profileDir, "careers", `${id}.sqlite`));
	await inCore(async ({ send, query }) => {
		await send("career.load", { id });
		for (let days = 0; days < 60; days += 1) {
			const { day } = await query<{ day: number }>("season.overview");
			const facts = await send("season.playDay", { day });
			const pending = facts.find(
				({ type }) => type === "competition.seriesPending",
			);
			if (pending)
				facts.push(
					...(await send("season.simulateSeries", { series: pending.series })),
				);
			if (facts.some(({ type }) => type === "dilemma.opened")) return;
		}
		throw new Error("nobody asks for anything");
	});
	return openSaved(playwright, {
		...{ profileDir, systemLocale, currency: undefined },
	});
}

/** The same question, asked by the press: no situation of theirs yet (#2091). */
export const askedByPress = (app: ElectronApplication) =>
	app.evaluate(() => {
		const query = riftCore.query.bind(riftCore);
		riftCore.query = async (body) => {
			const answer = (await query(body)) as { ok: boolean; view: unknown };
			const { kind } = JSON.parse(body);
			if (!answer.ok || !answer.view) return answer as never;
			if (kind === "career.dilemma")
				return {
					...answer,
					view: { ...(answer.view as OpenDilemma), asker: "press" },
				} as never;
			if (kind === "career.waitingMail")
				return {
					...answer,
					view: (answer.view as { kind: string }[]).filter(
						(message) => message.kind !== "dilemma",
					),
				} as never;
			return answer as never;
		};
	});
