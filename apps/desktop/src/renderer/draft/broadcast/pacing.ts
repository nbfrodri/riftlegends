import { draftTimer } from "../../settings/draft-timer";

// Milliseconds. The Electron frame meter samples the same animation windows.
export const pacing = {
	aiPauseMs: 800,
	// Only bans and picks can expire in the core. Each human turn lasts what
	// Settings > Match says (30 s by default, plan 32).
	get turnMs() {
		return draftTimer.get().seconds * 1000;
	},
	sweepMs: 320,
	// One cycle of the pulse on what is still being chosen (#435, #436).
	pendingPulseMs: 1200,
	// A new ban enters its slot, greys out and is stamped (#436).
	banStampMs: 520,
	// A bracket connector that a new result completes is drawn in (#486).
	bracketDrawMs: 400,
	// A draw ball rises from its pot to the stage, then travels to its slot (#714).
	drawRevealMs: 320,
	drawBallMs: 480,
	captionDelayMs: 480,
	captionEnterMs: 120,
	ease: [0.23, 1, 0.32, 1] as [number, number, number, number],
};
