import type { CareerFinances } from "@rift-legends/contracts";
import { countingCap } from "../../../packages/core/finance/limits";
import type { careersCore } from "./careers-core";
import { withView } from "./with-view";

type Apis = ReturnType<ReturnType<typeof careersCore>["apis"]>;

/** `view` after a change to its money, with the cap that counts then. */
export const recounted = (
	view: Omit<CareerFinances, "wageLimit">,
): CareerFinances => ({
	...view,
	wageLimit: countingCap(
		{ cap: view.wageCap.value, left: view.left.wages },
		view.leagueCap && {
			cap: view.leagueCap.value,
			left: view.leagueCap.left,
		},
	),
});

/** `career.finances` answers `change` of what the core says. */
export const withFinances = (
	apis: Pick<Apis, "core">,
	change: (view: CareerFinances) => CareerFinances,
) =>
	withView(apis, "career.finances", (view) =>
		recounted(change(view as CareerFinances)),
	);
