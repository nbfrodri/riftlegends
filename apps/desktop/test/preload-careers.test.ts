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

test("exposes only list and remove", () => {
	const { api } = setup();
	expect(Object.keys(api).sort()).toEqual(["list", "remove"]);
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
