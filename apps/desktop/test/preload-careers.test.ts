import { expect, test, vi } from "vitest";
import { createCareersApi } from "../src/preload/careers";
import { careerChannels } from "../src/shared/bridge";

// Plan 28, #805: the renderer asks the career library by id, never by path.

function setup() {
	const ipc = {
		invoke: vi.fn(async (_channel: string, _body?: string) => ({ ok: true })),
	};
	return { ipc, api: createCareersApi(ipc as never) };
}

test("exposes only list, remove, backups, check, restore, export and import", () => {
	const { api } = setup();
	expect(Object.keys(api).sort()).toEqual([
		"backups",
		"check",
		"export",
		"import",
		"list",
		"remove",
		"restore",
	]);
	for (const value of Object.values(api)) expect(typeof value).toBe("function");
});

test("sends each request as JSON on the library channel", async () => {
	const { api, ipc } = setup();
	await api.list();
	await api.remove("c1");
	expect(ipc.invoke.mock.calls).toEqual([
		[careerChannels.library, JSON.stringify({ action: "list" })],
		[careerChannels.library, JSON.stringify({ action: "remove", id: "c1" })],
	]);
});

test("exports by id and imports with no argument: main asks for the path (#810)", async () => {
	const { api, ipc } = setup();
	await api.export("c1");
	await api.import();
	expect(ipc.invoke.mock.calls).toEqual([
		[careerChannels.export, "c1"],
		[careerChannels.import],
	]);
});

test("asks for a career's copies and restores one by id and copy name (#809)", async () => {
	const { api, ipc } = setup();
	await api.backups("c1");
	await api.check("c1");
	await api.restore("c1", "month-2026-02");
	expect(ipc.invoke.mock.calls).toEqual([
		[careerChannels.library, JSON.stringify({ action: "backups", id: "c1" })],
		[careerChannels.library, JSON.stringify({ action: "check", id: "c1" })],
		[
			careerChannels.library,
			JSON.stringify({ action: "restore", id: "c1", copy: "month-2026-02" }),
		],
	]);
});
