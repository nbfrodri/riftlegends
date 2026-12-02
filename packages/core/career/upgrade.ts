import { type CoreError, encodeFact } from "@rift-legends/contracts";
import type { Fact, Session } from "../server/dispatcher";
import { SIM_VERSION } from "../version";
import type { CareerState } from "./career";

// A career saved with other rules (plan 13, P8, #730): it goes on with this
// build's rules, and `career.upgraded` records the change after its facts,
// which stay as they were played. A career of newer rules is not opened.

type Upgraded =
	| {
			readonly ok: true;
			readonly session: Session<CareerState>;
			readonly facts: readonly Fact[];
	  }
	| { readonly ok: false; readonly error: CoreError };

/**
 * Brings a loaded career to the rules `sim` (this build's). The upgrade is the
 * session's last command, so a retry of the command before it is stale.
 */
export function upgradeCareer(
	session: Session<CareerState>,
	sim = SIM_VERSION,
): Upgraded {
	const { career, setup } = session.state;
	if (!career) throw new Error("There is no career to upgrade");
	const from = career.versions.sim;
	if (from > sim)
		return { ok: false, error: { code: "career-too-new", params: {} } };
	if (from === sim) return { ok: true, session, facts: [] };
	const facts = [
		{
			type: "career.upgraded",
			position: session.position,
			fromSimVersion: from,
			simVersion: sim,
			gameVersion: setup.gameVersion,
		},
	];
	return {
		ok: true,
		facts,
		session: {
			id: session.id,
			position: session.position + facts.length,
			state: {
				...session.state,
				career: { ...career, versions: { ...career.versions, sim } },
			},
			last: {
				expectedPosition: session.position,
				// No command has this key, so nothing retries the upgrade.
				key: encodeFact({ kind: "career.upgraded", payload: { sim } }),
				facts,
			},
		},
	};
}
