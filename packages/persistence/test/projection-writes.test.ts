import { DatabaseSync } from "node:sqlite";
import { expect, it, vi } from "vitest";
import { createProjections, project } from "../projections";

it("advances the projection position without preparing row inserts for a draft turn", () => {
	const db = new DatabaseSync(":memory:");
	try {
		createProjections(db);
		const prepare = vi.spyOn(db, "prepare");
		project(db, 0, [{ type: "draft.picked", position: 0 }], 1);
		expect(
			db.prepare("SELECT position FROM projections_meta").get()?.position,
		).toBe(1);
		expect(
			prepare.mock.calls.filter(([sql]) => sql.startsWith("INSERT")),
		).toEqual([]);
	} finally {
		db.close();
	}
});
