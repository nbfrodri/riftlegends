import { icons } from "@iconify-json/game-icons";
import { expect, test } from "vitest";
import { menuIcons } from "../src/renderer/menu-icons";

// The menu ships only the game-icons.net icons it uses (CC BY 3.0, credited
// in NOTICE.md), copied from the package so the 6 MB set stays out of the
// bundle. They must stay byte for byte the package's.
test.each(Object.entries(menuIcons))(
	"%s is the game-icons icon",
	(name, icon) => {
		expect(icon).toEqual({
			body: icons.icons[name]?.body,
			width: icons.width,
			height: icons.height,
		});
	},
);
