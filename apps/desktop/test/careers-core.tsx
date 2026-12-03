import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA_VERSION } from "@rift-legends/persistence";
import { vi } from "vitest";
import {
	careerFolder,
	careerId,
	client,
	forge,
} from "../src/core-host/career.fixtures";
import type { CareersApi } from "../src/shared/bridge";
import { hostCore } from "./season-core";

// Real career files for the screens of plan 28: a folder per test, careers
// created by the core host as «Nueva carrera» would, and the renderer's core
// and career library both answered by one host on that folder.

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
		/** Creates closed careers in order and returns their ids. */
		create(...labels: { name: string; ironman?: boolean; team?: string }[]) {
			const core = host();
			const ids = labels.map(({ name, ironman = false, team = "forge" }) =>
				careerId(
					client(core).send("career.create", {
						...forge,
						team,
						name,
						ironman,
					}),
				),
			);
			core.close();
			return ids;
		},
		/** Sets when the host last opened the career. */
		opened: (id: string, iso: string) =>
			setMeta(id, `UPDATE meta SET last_opened = '${iso}'`),
		/** Makes the career one of a newer version of the game. */
		tooNew: (id: string) =>
			setMeta(id, `UPDATE meta SET schema_version = ${SCHEMA_VERSION + 1}`),
		/** A file of the folder that is not a career. */
		damaged: (id: string) => writeFileSync(file(id), "not a career"),
		/** The renderer's APIs, answered by one host on the folder. */
		apis() {
			const core = host();
			let id = 0;
			const library = async (request: object) =>
				core.receive({
					id: --id,
					op: "library",
					body: JSON.stringify(request),
				}).result as never;
			const careers = {
				list: vi.fn(() => library({ action: "list" })),
				remove: vi.fn((career: string) =>
					library({ action: "remove", id: career }),
				),
				// The save and open dialogs of main, cancelled (#810).
				export: vi.fn(async () => ({ ok: true as const, canceled: true })),
				import: vi.fn(async () => ({
					ok: true as const,
					canceled: true as const,
				})),
			} satisfies CareersApi;
			return { host: core, core: hostCore(undefined, core), careers };
		},
	};
}
