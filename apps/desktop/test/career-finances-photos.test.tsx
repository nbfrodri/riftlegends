import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { careersCore } from "./careers-core";
import { fakeAssets } from "./fake-assets";
import { openCareer } from "./open-career";

// #1622: with the real content, Finances shows the official photos.

vi.mock("../src/renderer/careers/career-session", async (original) => ({
	...(await original<object>()),
	useContentSet: () => "real",
}));
vi.setConfig({ testTimeout: 30_000 });
afterEach(cleanup);
beforeEach(() => localStorage.clear());

const careers = careersCore();

test("the contracts carry the official photos", async () => {
	careers.create({ name: "Forge" });
	const photo = "rift-asset://photos/forge-top.png";
	const assets = fakeAssets({ state: "ready", version: "16.23" });
	assets.api.playerPhotos.mockResolvedValue({ "forge-top": photo });
	// The career is a fictional one: only the screen takes it for a real one.
	const apis = careers.apis();
	const query = apis.core.query.getMockImplementation();
	apis.core.query.mockImplementation(
		(request) =>
			query?.(
				"content" in request.params
					? { ...request, params: { ...request.params, content: "fictional" } }
					: (request as never),
			) as never,
	);
	const { user, sidebar } = await openCareer(
		{ ...careers, apis: () => apis },
		"es-ES",
		assets,
	);
	await user.click(sidebar.getByRole("button", { name: "Finanzas" }));
	const contracts = await screen.findByRole("region", { name: "Contratos" });
	await waitFor(() =>
		expect(contracts.querySelector(`img[src="${photo}"]`)).toBeTruthy(),
	);
	// The name is next to it: read once.
	expect(
		within(contracts).queryByRole("img", { name: /^Foto|^Retrato/ }),
	).toBeNull();
});
