import { expect, it } from "vitest";
import { damageOf } from "./champion-kit-profile.ts";

it("counts true damage on the side of the larger damage type (#1148)", () => {
	expect(damageOf([63, 12, 25], false)).toBe("physical");
	expect(damageOf([0, 67, 33], false)).toBe("magic");
	expect(damageOf([20, 60, 20], false)).toBe("magic");
});

it("keeps balanced kits mixed and enchanters as utility (#1148)", () => {
	expect(damageOf([50, 50, 0], false)).toBe("mixed");
	expect(damageOf([40, 40, 20], false)).toBe("mixed");
	expect(damageOf([0, 100, 0], true)).toBe("utility");
});
