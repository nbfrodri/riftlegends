import type { MatchCauseKey } from "../cause-keys";
import type { Contest, Phase } from "./index";

type FactorKey = MatchCauseKey | `${MatchCauseKey}.${Phase}`;
export type Weights = Partial<Record<FactorKey, number>>;

/**
 * Percent of each factor in each contest and phase. A balance constant:
 * the calibration of plan 08 tunes it.
 */
export const WEIGHTS: Record<Contest | Phase, Weights> = {
	lane: {
		lanes: 100,
		farming: 60,
		mechanics: 60,
		mastery: 60,
		matchup: 100,
		matchupKnowledge: 300,
		meta: 60,
		chemistry: 30,
	},
	jungle: {
		jungler: 100,
		roaming: 50,
		anticipation: 50,
		skirmishing: 250,
		communication: 20,
		mastery: 40,
		meta: 40,
		chemistry: 40,
	},
	fight: {
		teamfight: 100,
		mechanics: 40,
		positioning: 60,
		communication: 50,
		mastery: 40,
		synergy: 100,
		frontline: 100,
		cc: 100,
		peel: 100,
		meta: 40,
		chemistry: 50,
	},
	objective: {
		macro: 100,
		jungler: 50,
		vision: 60,
		objectiveControl: 60,
		communication: 30,
		mastery: 20,
		meta: 20,
		chemistry: 50,
	},
	siege: {
		macro: 60,
		waves: 80,
		teamfight: 60,
		frontline: 50,
		mastery: 20,
		meta: 20,
		chemistry: 30,
	},
	early: {
		lanes: 80,
		farming: 40,
		mechanics: 60,
		jungler: 60,
		roaming: 40,
		anticipation: 40,
		matchup: 80,
		mastery: 40,
		meta: 40,
		chemistry: 30,
		"power.early": 100,
		"tempo.early": 100,
	},
	mid: {
		macro: 80,
		teamfight: 60,
		waves: 40,
		vision: 40,
		objectiveControl: 40,
		jungler: 30,
		synergy: 60,
		mastery: 40,
		meta: 40,
		chemistry: 40,
		"power.mid": 100,
	},
	late: {
		teamfight: 100,
		macro: 60,
		positioning: 50,
		communication: 40,
		synergy: 60,
		frontline: 50,
		mastery: 40,
		meta: 40,
		chemistry: 40,
		"power.late": 100,
		"tempo.late": 100,
	},
};
