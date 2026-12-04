import { storedSetting } from "./stored-setting";

/** How the AI takes its draft turns (#1010). */
export const AI_PACES = ["realistic", "fast"] as const;
export type AiPace = (typeof AI_PACES)[number];

export const AI_PACE_STORAGE_KEY = "riftlegends.aiPace";

export const defaultAiPace: AiPace = "realistic";

const parse = (value: unknown): AiPace | null =>
	AI_PACES.find((pace) => pace === value) ?? null;

/** Main adds `aiPace=fast` only for the end-to-end tests, so they keep their length. */
const startingPace = (): AiPace => {
	try {
		return (
			parse(new URLSearchParams(window.location.search).get("aiPace")) ??
			defaultAiPace
		);
	} catch {
		return defaultAiPace;
	}
};

/**
 * Settings > Match (#1010): «Realista» times each AI ban and pick by how close
 * its decision is and may feint; «Rápido» keeps a short fixed pause.
 */
export const aiPace = storedSetting(AI_PACE_STORAGE_KEY, parse, startingPace);
