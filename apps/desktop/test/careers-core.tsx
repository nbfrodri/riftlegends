import { copyFileSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
	CoreError,
	DraftView,
	SavedMarket,
	StaffMember,
} from "@rift-legends/contracts";
import { SIM_VERSION } from "@rift-legends/core";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { vi } from "vitest";
import {
	draftTurn,
	forgeAt,
} from "../../../packages/core/career/career.fixtures";
import { marketContent } from "../../../packages/core/career/market.fixtures";
import {
	type Client,
	careerFolder,
	careerId,
	client,
	drafting,
	forge,
	player,
} from "../src/core-host/career.fixtures";
import type { CareersApi } from "../src/shared/bridge";
import { hostCore } from "./season-core";

// Real career files for the screens of plan 28: a folder per test, careers
// created by the core host as «Nueva carrera» would, and the renderer's core
// and career library both answered by one host on that folder.

type Refusal = { ok: false; error: CoreError };

/** What the tests of the sacking change of a saved career (plan 14 §6). */
export interface SavedState {
	sacking: boolean;
	sackingChosen: boolean;
	history: { season: number; objectives: { id: string; met: boolean }[] }[];
	sacked: { season: number; reason: "grave" | "repeated" } | null;
	offers: {
		offerId: string;
		team: string;
		expires: number;
		kind: "preseason" | "vacancy";
	}[];
	/** Absent in the careers saved before #1758. */
	managers?: {
		id: string;
		nick: string;
		nationality?: string;
		profile: string;
		team: string | null;
	}[];
	contracts: {
		player?: string;
		salary: number;
		buyout?: number;
		estimated?: string[];
	}[];
	market: SavedMarket;
}

export function careersCore() {
	const { folder, host } = careerFolder();
	const file = (id: string) => join(folder(), `${id}.sqlite`);
	const setMeta = (id: string, sql: string) => {
		const db = new DatabaseSync(file(id));
		db.exec(sql);
		db.close();
	};

	return {
		folder,
		/**
		 * Creates closed careers in order and returns their ids. With `league`,
		 * the career copies a fictional league of that many teams.
		 */
		create(
			...labels: {
				name: string;
				ironman?: boolean;
				team?: string;
				league?: number;
				/** Forge loses its series: its players are at 0. */
				weak?: boolean;
				/** The career copies a fictional league of four with this staff. */
				staff?: StaffMember[];
				/** The same league, where every club has a substitute top. */
				bench?: boolean;
			}[]
		) {
			return labels.map(
				({
					name,
					ironman = false,
					team = "forge",
					league,
					weak,
					staff,
					bench,
				}) => {
					const core = host({
						...(league && { league }),
						...(weak && { fictional: forgeAt(0) }),
						...(bench && { fictional: marketContent() }),
						...(staff && {
							fictional: () => {
								const content = forgeAt()();
								return { ...content, match: { ...content.match, staff } };
							},
						}),
					});
					const id = careerId(
						client(core).send("career.create", {
							...forge,
							team,
							name,
							ironman,
						}),
					);
					core.close();
					return id;
				},
			);
		},
		/** Plays the closed career's season to its final stop. */
		playSeason(id: string) {
			const core = host();
			const game = client(core);
			game.send("career.load", { id });
			const { step } = player(forge.team, 1, 50);
			while (step(game));
			core.close();
		},
		/** Sends a command to a closed career, which is saved and closed again. */
		send(id: string, ...command: Parameters<Client["send"]>) {
			const core = host();
			const game = client(core);
			game.send("career.load", { id });
			game.send(...command);
			core.close();
		},
		/** Plays the closed career until the user's series waits, not started. */
		playToSeries(id: string) {
			const core = host();
			const game = client(core);
			game.send("career.load", { id });
			for (let waits = false; !waits; ) {
				const { day } = game.query("season.overview", {}) as { day: number };
				waits = game
					.send("season.playDay", { day })
					.some(({ type }) => type === "competition.seriesPending");
			}
			core.close();
		},
		/**
		 * Plays the closed career to the user's first series of at least `bestOf`
		 * maps, and that one until `stop` says so of its draft.
		 */
		playSeriesTo(
			id: string,
			bestOf: number,
			stop: (view: DraftView) => boolean,
		) {
			const core = host();
			const game = client(core);
			game.send("career.load", { id });
			for (let playing = false; !playing; ) {
				const { day } = game.query("season.overview", {}) as { day: number };
				const pending = game
					.send("season.playDay", { day })
					.find(({ type }) => type === "competition.seriesPending");
				if (!pending) continue;
				const { next } = game.query("career.overview", {}) as {
					next: { bestOf: number };
				};
				playing = next.bestOf >= bestOf;
				game.send(playing ? "season.playSeries" : "season.simulateSeries", {
					series: pending.series,
				});
			}
			while (
				drafting(game) &&
				!stop(game.query("draft.view", {}) as unknown as DraftView)
			)
				draftTurn(game, forge.team);
			core.close();
		},
		/** Changes what the closed career's file says of its state. */
		edit(id: string, change: (state: SavedState) => void) {
			const db = new DatabaseSync(file(id));
			const row = db.prepare("SELECT state FROM state").get();
			const state = JSON.parse(String(row?.state)) as SavedState;
			change(state);
			db.prepare("UPDATE state SET state = ?").run(JSON.stringify(state));
			db.close();
		},
		/**
		 * Tells, on the closed career's first day, that the clubs sacked or hired
		 * the manager that `from` has in the saved state (plan 52, V3).
		 */
		tellManagers(
			id: string,
			moves: { kind: "left" | "hired"; team: string; from: string }[],
		) {
			const db = new DatabaseSync(file(id));
			const row = db.prepare("SELECT state FROM state").get();
			const { managers } = JSON.parse(String(row?.state)) as SavedState;
			const insert = db.prepare(
				"INSERT INTO projections_managers (row) VALUES (?)",
			);
			for (const { kind, team, from } of moves)
				insert.run(
					JSON.stringify({
						kind,
						position: 1,
						year: 2026,
						day: 0,
						team,
						manager: managers?.find((known) => known.team === from)?.id,
						reason: kind === "left" ? "sacked" : null,
					}),
				);
			db.close();
		},
		/** Sets when the host last opened the career. */
		opened: (id: string, iso: string) =>
			setMeta(id, `UPDATE meta SET last_opened = '${iso}'`),
		/** Makes the career one of a newer version of the game. */
		tooNew: (id: string) =>
			setMeta(id, `UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`),
		/** Rules of a newer version under this build's schema (#1948). */
		newerRules: (id: string) =>
			setMeta(id, `UPDATE meta SET sim_version = ${SIM_VERSION + 1}`),
		/** A file of the folder that is not a career. */
		damaged: (id: string) => writeFileSync(file(id), "not a career"),
		/** The disk fails to read the career, until the spy is restored. */
		unreadable(id: string) {
			const prepare = DatabaseSync.prototype.prepare;
			return vi
				.spyOn(DatabaseSync.prototype, "prepare")
				.mockImplementation(function (this: DatabaseSync, sql: string) {
					if (this.location() !== file(id)) return prepare.call(this, sql);
					throw Object.assign(new Error("disk I/O error"), {
						code: "ERR_SQLITE_ERROR",
						errcode: 10,
					});
				});
		},
		/** Sets the game date the career has reached. */
		played: (id: string, gameDate: string) =>
			setMeta(id, `UPDATE meta SET game_date = '${gameDate}'`),
		/**
		 * A copy of the closed career as #808 writes them, `month-AAAA-MM` or
		 * `safety`, at the game date `gameDate`, written at `savedAt`.
		 */
		backup(id: string, copy: string, gameDate: string, savedAt: string) {
			const dir = join(folder(), "backups", id);
			const path = join(dir, `${copy}.sqlite`);
			mkdirSync(dir, { recursive: true });
			copyFileSync(file(id), path);
			const db = new DatabaseSync(path);
			db.exec(`UPDATE meta SET game_date = '${gameDate}'`);
			db.close();
			utimesSync(path, new Date(savedAt), new Date(savedAt));
		},
		/**
		 * The renderer's APIs, answered by one host on the folder. Exports and
		 * imports go through main's dialogs: `dialogs` holds the path each one
		 * answers, and none means the user cancelled it.
		 */
		apis() {
			const core = host();
			const dialogs: { save?: string; open?: string } = {};
			let id = 0;
			const library = async (request: object) =>
				(
					await core.handle({
						id: --id,
						op: "library",
						body: JSON.stringify(request),
					})
				).result as never;
			/** The host's answer to one of main's file operations. */
			const files = async <T extends object>(message: object) =>
				(await core.handle({ id: --id, ...message })).result as
					| ({ ok: true } & T)
					| Refusal;
			const careers = {
				list: vi.fn(() => library({ action: "list" })),
				remove: vi.fn((career: string) =>
					library({ action: "remove", id: career }),
				),
				backups: vi.fn((career: string) =>
					library({ action: "backups", id: career }),
				),
				check: vi.fn((career: string) =>
					library({ action: "check", id: career }),
				),
				restore: vi.fn((career: string, copy: string) =>
					library({ action: "restore", id: career, copy }),
				),
				export: vi.fn(async (career: string) => {
					const path = dialogs.save;
					if (path === undefined) return { ok: true as const, canceled: true };
					const result = await files<object>({ op: "export", career, path });
					return result.ok ? { ok: true as const, canceled: false } : result;
				}),
				import: vi.fn(async () => {
					const path = dialogs.open;
					if (path === undefined)
						return { ok: true as const, canceled: true as const };
					const result = await files<{ id: string }>({ op: "import", path });
					return result.ok
						? { ok: true as const, canceled: false as const, id: result.id }
						: result;
				}),
			} satisfies CareersApi;
			return { host: core, core: hostCore(undefined, core), careers, dialogs };
		},
	};
}
