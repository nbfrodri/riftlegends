import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AssetsProvider } from "../src/renderer/assets";
import { LeagueLogo } from "../src/renderer/assets/league-logo";
import { fakeAssets } from "./fake-assets";

afterEach(cleanup);

test("shows an accessible fallback and replaces it with a synced league logo", async () => {
	const assets = fakeAssets({ state: "ready", version: "1.0" });
	const view = render(
		<AssetsProvider api={assets.api}>
			<LeagueLogo id="LCK" name="LCK" />
		</AssetsProvider>,
	);
	expect(view.getByRole("img", { name: "LCK" }).tagName).toBe("svg");
	const url = "rift-asset://leagues/leagues/lck.png";
	assets.api.leagueLogos.mockResolvedValue({ LCK: url });
	await act(async () => assets.logosChanged());
	const logo = view.getByRole("img", { name: "LCK" });
	expect(logo.getAttribute("src")).toBe(url);
	fireEvent.error(logo);
	expect(view.getByRole("img", { name: "LCK" }).tagName).toBe("svg");
});

test("#1008: on a plate, the logo sits on a dark square of the same footprint", async () => {
	const assets = fakeAssets({ state: "ready", version: "1.0" });
	assets.api.leagueLogos.mockResolvedValue({
		LCK: "rift-asset://leagues/leagues/lck.png",
	});
	const view = render(
		<AssetsProvider api={assets.api}>
			<LeagueLogo id="LCK" name="LCK" className="size-5" plate />
			<LeagueLogo id="LEC" name="LEC" className="size-5" plate />
		</AssetsProvider>,
	);
	await act(async () => assets.logosChanged());
	for (const name of ["LCK", "LEC"]) {
		const plate = view.getByRole("img", { name }).parentElement;
		// A selected option is filled with the light action colour (#987): a
		// white logo like LCK's needs the dark canvas behind it to read.
		expect(plate?.className).toContain("bg-canvas");
		expect(plate?.className).toContain("size-5");
	}
});
