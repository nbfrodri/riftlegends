import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { LANGUAGE_STORAGE_KEY } from "../src/renderer/language";
import { fakeSettings } from "./fake-settings";

vi.mock("react-dom/client", () => ({
	createRoot: vi.fn(() => ({ render: vi.fn() })),
}));
// Nothing renders (`render` is a mock), so the router and its screens are not
// needed: importing them cold took the test past 5 s under load (#940). The
// router has its own tests.
vi.mock("../src/renderer/router", () => ({ createAppRouter: vi.fn() }));

afterEach(() => {
	document.body.replaceChildren();
	document.documentElement.lang = "";
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
	vi.resetModules();
});

test.each([
	{ stored: "es", locale: "es", calls: 0 },
	{ stored: null, locale: "en", calls: 1 },
])(
	"mounts in $locale when system locale IPC is broken and preference is $stored",
	async ({ stored, locale, calls }) => {
		const systemLocale = vi.fn().mockRejectedValue(new Error("IPC failed"));
		vi.stubGlobal("riftlegends", {
			systemLocale,
			settings: fakeSettings().api,
		});
		if (stored) localStorage.setItem(LANGUAGE_STORAGE_KEY, stored);
		const root = document.createElement("div");
		root.id = "root";
		document.body.append(root);

		await import("../src/renderer/index");

		await vi.waitFor(() => {
			expect(createRoot).toHaveBeenCalledWith(root);
			expect(document.documentElement.lang).toBe(locale);
		});
		expect(systemLocale).toHaveBeenCalledTimes(calls);
	},
);

// #1326: the music waits for the main menu, not the loading screen.
test("booting the page starts no music", async () => {
	const started: string[] = [];
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
	vi.stubGlobal(
		"Audio",
		class {
			src = "";
			loop = false;
			volume = 1;
			async play() {
				started.push(this.src);
			}
			pause() {}
			addEventListener() {}
		},
	);
	vi.stubGlobal("riftlegends", {
		systemLocale: vi.fn().mockResolvedValue("en-US"),
		settings: fakeSettings().api,
	});
	const root = document.createElement("div");
	root.id = "root";
	document.body.append(root);

	await import("../src/renderer/index");

	await vi.waitFor(() => expect(createRoot).toHaveBeenCalledWith(root));
	expect(started).toEqual([]);
});
