import type { ElectronApplication, Locator, Page } from "@playwright/test";
import type { CoreBridge } from "../src/main/core-bridge";
import { expect } from "./fixtures";

declare const riftCore: CoreBridge;
declare const coreTape: {
	count(): number;
	at(index: number): Promise<CoreAnswer>;
};

const escapePattern = (text: string) =>
	text.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");

type QuickDraftScreen =
	| "setup"
	| "side-choice"
	| "side-locked"
	| "draft"
	| "roles"
	| "game-plan"
	| "match"
	| "game-result"
	| "series-result";

/** Pin only the series root seed. Both choices still go through the real core. */
export async function seedNextSeries(app: ElectronApplication, seed: number) {
	await app.evaluate((_, seed) => {
		const { send } = riftCore;
		riftCore.send = (body) => {
			const command = JSON.parse(body);
			if (command.kind !== "series.start") return send(body);
			riftCore.send = send;
			command.payload.seed = seed;
			return send(JSON.stringify(command));
		};
	}, seed);
}

/** What main's core bridge answered, as the tape records it. */
interface CoreAnswer {
	/** The request kind, or `open` for a session. */
	kind: string;
	ok: boolean;
	/** Of `draft.view`: bans and picks made so far, and who acts next. */
	done?: number;
	turn?: { mine: boolean; action: string } | null;
}

/**
 * The core's answers in the order main served them (#1679). A step that
 * depends on the core marks the tape before its click, then waits for the
 * answer its screen is drawn from; only then does the UI check run, so that
 * one waits for the paint and never for a core that is slow on a loaded
 * runner (#1630). Nothing here has a time limit of its own: a core that never
 * answers ends the test at its timeout.
 */
interface CoreTape {
	/** Where the tape is now: the answers from here on are the step's. */
	mark(): Promise<number>;
	/** The first answer from `from` on that `matches`. */
	served(
		from: number,
		matches: (answer: CoreAnswer) => boolean,
	): Promise<CoreAnswer>;
}

/**
 * Starts the tape. Call it before `seedNextSeries`, which restores the
 * `send` it found and would drop the tape's. `mine` is the first team of the
 * `series.start` command, the user's.
 */
async function recordCore(app: ElectronApplication): Promise<CoreTape> {
	await app.evaluate(() => {
		const answers: CoreAnswer[] = [];
		const waiting: (() => void)[] = [];
		let mine: string | null = null;
		const record = (answer: CoreAnswer) => {
			answers.push(answer);
			for (const wake of waiting.splice(0)) wake();
		};
		const { open, send, query } = riftCore;
		riftCore.open = async (module) => {
			const result = await open(module);
			record({ kind: "open", ok: result.ok });
			return result;
		};
		riftCore.send = async (body) => {
			const command = JSON.parse(body);
			if (command.kind === "series.start") mine = command.payload.teams[0];
			const result = await send(body);
			record({ kind: command.kind, ok: result.ok });
			return result;
		};
		riftCore.query = async (body) => {
			const { kind } = JSON.parse(body);
			const result = await query(body);
			const view = result.ok && "view" in result ? result.view : null;
			if (kind !== "draft.view" || !view || typeof view !== "object") {
				record({ kind, ok: result.ok });
				return result;
			}
			const { blue, red, turn } = view as {
				blue: { bans: unknown[]; picks: unknown[] };
				red: { bans: unknown[]; picks: unknown[] };
				turn: { team: string; action: string } | null;
			};
			record({
				kind,
				ok: true,
				done:
					blue.bans.length +
					blue.picks.length +
					red.bans.length +
					red.picks.length,
				turn: turn && { mine: turn.team === mine, action: turn.action },
			});
			return result;
		};
		Object.assign(globalThis, {
			coreTape: {
				count: () => answers.length,
				async at(index: number) {
					while (answers.length <= index)
						await new Promise<void>((resolve) => waiting.push(resolve));
					return answers[index];
				},
			},
		});
	});
	return {
		mark: () => app.evaluate(() => coreTape.count()),
		async served(from, matches) {
			for (let index = from; ; index++) {
				const answer = await app.evaluate((_, at) => coreTape.at(at), index);
				if (matches(answer)) return answer;
			}
		},
	};
}

const answered = (kind: string) => (answer: CoreAnswer) =>
	answer.kind === kind && answer.ok;

/** A `draft.view` where the next action is `actions`, by the user or the AI. */
const viewAt =
	(actions: readonly string[], mine?: boolean, after = -1) =>
	({ kind, turn, done = 0 }: CoreAnswer) =>
		kind === "draft.view" &&
		done > after &&
		turn != null &&
		actions.includes(turn.action) &&
		(mine === undefined || turn.mine === mine);

/**
 * The user's options on «Lado y orden». The group is named because the
 * radio groups of the screen before (the setup) are still there for a moment
 * after «Empezar serie»; an unnamed one could check them instead (#1479).
 */
export const sideChoices = (page: Page) =>
	page.getByRole("radiogroup", { name: /^Elección de / }).getByRole("radio");

/** Takes the user's last side option once it is the user's turn to choose. */
export const chooseLastSide = (page: Page) =>
	sideChoices(page).last().check({ force: true });

export const playQuickDraftBo5 = (
	app: ElectronApplication,
	page: Page,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
	inspectChoices?: () => Promise<void>,
	names: readonly [string, string] = ["Forge", "Shoal"],
) => playQuickDraft(app, page, 5, capture, inspectChoices, names);

/** Plays a whole quick-draft series of 1, 3 or 5 maps with the real core. */
export async function playQuickDraft(
	app: ElectronApplication,
	page: Page,
	bestOf: 1 | 3 | 5,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
	inspectChoices?: () => Promise<void>,
	[mine, theirs]: readonly [string, string] = ["Forge", "Shoal"],
) {
	const needed = (bestOf + 1) / 2;
	const core = await recordCore(app);
	await seedNextSeries(app, 198);
	// Click, wait for the answer the next screen is drawn from, then check it.
	// Gives back where the tape was at the click.
	const afterCore = async (
		click: Locator,
		matches: (answer: CoreAnswer) => boolean,
	) => {
		const from = await core.mark();
		await click.click();
		await core.served(from, matches);
		return from;
	};

	const heading = (name: string) =>
		page.getByRole("heading", { level: 1, name, exact: true });
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const choices = sideChoices(page);
	const draft = heading("Draft");

	await afterCore(button("Draft rápido"), answered("series.options"));
	await expect(heading("Configurar serie")).toBeVisible();
	await page.getByRole("radio", { name: `Bo${bestOf}` }).check({ force: true });
	// Fearless hard is the default: champions played earlier are locked.
	await expect(
		page.getByRole("radio", { name: "Hard", exact: true }),
	).toBeChecked();
	await capture?.("setup");
	// The user takes the turn to choose a side once the core shows it.
	await afterCore(button("Empezar serie"), viewAt(["side"], true));

	const wins: [number, number] = [0, 0];
	const ownPattern = escapePattern(mine);
	const rivalPattern = escapePattern(theirs);
	for (let game = 1; game <= bestOf; game++) {
		await expect(heading("Lado y orden")).toBeVisible();
		await expect(choices.first()).toBeVisible();
		await inspectChoices?.();
		if (game === 1) await capture?.("side-choice");
		if (game === 3) {
			// #434: fearless locks each team's champions, grouped by map.
			const locked = page.getByRole("region", {
				name: "Campeones bloqueados",
			});
			for (const map of [1, 2])
				await expect(
					locked.getByRole("list", { name: `Jugado en el mapa ${map}` }),
				).toHaveCount(2);
			await capture?.("side-locked");
		}
		await chooseLastSide(page);
		// The AI's side and the draft's first turn come from the core.
		const sided = await afterCore(
			button("Confirmar decisión"),
			viewAt(["ban", "pick"]),
		);
		await expect(button("Ir al draft")).toBeVisible();
		const decisions = page
			.getByRole("list", { name: "Decisiones" })
			.getByRole("listitem");
		await expect(decisions).toHaveCount(2);
		await expect(decisions.filter({ hasText: "Pendiente" })).toHaveCount(0);
		await expect(page.getByText(/Motivo del coach/)).toBeVisible();
		await button("Ir al draft").click();

		await expect(draft).toBeVisible();
		await makeDraftMoves(page, game === 1 ? capture : undefined, {
			core,
			from: sided,
		});

		// The AI finishes the picks and assigns its roles; then it is the user's turn.
		await core.served(sided, viewAt(["roles"], true));
		await expect(heading("Roles")).toBeVisible();
		const own = page.getByRole("region", { name: `Quinteto de ${mine}` });
		const rival = page.getByRole("region", { name: `Quinteto de ${theirs}` });
		await expect(rival.getByRole("article")).toHaveCount(5);
		const swaps = own.getByRole("button", { name: /^Intercambiar / });
		await expect(swaps).toHaveCount(5);
		const first = await swaps.first().getAttribute("aria-label");
		await swaps.first().click();
		await expect(own.locator('[data-swap="pending"]')).toHaveCount(1);
		await own.getByRole("article").nth(1).click();
		await expect(swaps.nth(1)).toHaveAttribute("aria-label", first ?? "");
		await expect(
			page.getByRole("status").filter({ hasText: "Intercambiados" }),
		).toBeVisible();
		if (game === 1) await capture?.("roles");
		await afterCore(button("Confirmar reparto"), answered("match.plan"));

		await expect(heading("Plan de partida")).toBeVisible();
		if (game === 1) await capture?.("game-plan");
		// The core simulates the game while the loading screen shows (#1630).
		const played = await afterCore(button("Jugar"), answered("match.view"));
		await expect(heading("Partida en curso")).toBeVisible();
		await button("Saltar al final").click();
		await expect(button("Ver resultado")).toBeVisible();
		if (game === 1) await capture?.("match");
		await afterCore(button("Ver resultado"), answered("series.summary"));

		await expect(heading("Resultado")).toBeVisible();
		const winnerHeading = page.getByRole("heading", {
			level: 2,
			name: new RegExp(`^Victoria de (${ownPattern}|${rivalPattern})$`),
		});
		await expect(winnerHeading).toBeVisible();
		const winner =
			(await winnerHeading.getAttribute("aria-label")) === `Victoria de ${mine}`
				? 0
				: 1;
		wins[winner]++;

		if (wins[winner] === needed) {
			await expect(
				page.getByText("Ganador de la serie", { exact: true }),
			).toBeVisible();
			const score = (text: string) =>
				page
					.getByRole("region", { name: "Ganador de la serie" })
					.getByRole("img", { name: `Serie: ${text}`, exact: true });
			// #1499: the user's team on the left.
			await expect(
				score(
					`${mine} ${wins[0]} a ${wins[1]} ${theirs}, al mejor de ${bestOf}`,
				),
			).toBeAttached();
			const recap = page.getByRole("table", { name: "Recorrido de la serie" });
			await expect(recap.getByRole("row")).toHaveCount(game + 1);
			await expect(
				page.getByRole("region", { name: "MVP de la serie" }),
			).toBeVisible();
			await capture?.("series-result");
			return;
		}

		await expect(
			page.getByText(`Ganador del mapa ${game}`, { exact: true }),
		).toBeVisible();
		if (game === 1) await capture?.("game-result");
		await button("Siguiente mapa").click();
		// The core may have shown the user's side turn already, while this map
		// ended, or the AI chooses first once the draft screen is back.
		await core.served(played, viewAt(["side"], true));
	}
	throw new Error(`The Bo${bestOf} should end once a team wins ${needed}`);
}

/**
 * Plays the user's five bans and five picks. With `watch`, each turn waits
 * for the core to show it (the AI turns before it included) and then checks
 * the screen; without, it only looks at the screen (#1421).
 */
export async function makeDraftMoves(
	page: Page,
	capture?: (screen: QuickDraftScreen) => Promise<void>,
	watch?: { core: CoreTape; from: number },
) {
	const availableChampion = page
		.getByRole("group", { name: "Campeones", exact: true })
		.getByRole("button", { disabled: false })
		.first();
	const choose = page.getByRole("heading", { name: "Elige un campeón" });
	const confirm = page.getByRole("button", {
		name: /^Confirmar (veto|elección)$/,
	});
	let bans = 0;
	let done = -1;
	let from = watch?.from ?? 0;
	for (let turn = 0; turn < 10; turn++) {
		if (watch) {
			const shown = await watch.core.served(
				from,
				viewAt(["ban", "pick"], true, done),
			);
			done = shown.done ?? done;
			await expect(choose).toBeVisible();
		} else await waitForOwnTurn(page, choose);
		if ((await confirm.textContent())?.trim() === "Confirmar veto") bans++;
		if (turn === 4) await capture?.("draft");
		if (watch) from = await watch.core.mark();
		await availableChampion.click();
		await confirm.click();
	}
	expect(bans).toBe(5);
}

/**
 * Waits for the user's ban or pick one turn at a time (#1421). Each AI turn
 * pauses on purpose and then waits for the core, so two in a row can outlast
 * one expect timeout on a slow runner; each step here waits for one change.
 */
async function waitForOwnTurn(page: Page, choose: Locator) {
	const label = page.getByText(/^(Veto \d+|Elección [BR]\d+) de /);
	while (!(await choose.isVisible())) {
		const shown = (await label.textContent()) ?? "";
		const next = label.filter({
			hasNotText: new RegExp(`^${escapePattern(shown)}$`),
		});
		// On the user's turn both show: the new label and the heading.
		await expect(choose.or(next).first()).toBeVisible();
	}
}
