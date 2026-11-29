// Milliseconds. The Electron frame meter samples the same animation windows.
export const pacing = {
	aiPauseMs: 800,
	// Only bans and picks can expire in the core. Each human turn gets 30 s.
	turnMs: 30_000,
	sweepMs: 320,
	// One cycle of the pulse on what is still being chosen (#435, #436).
	pendingPulseMs: 1200,
	// A new ban enters its slot, greys out and is stamped (#436).
	banStampMs: 520,
	// A bracket connector that a new result completes is drawn in (#486).
	bracketDrawMs: 400,
	// The record of a champion in the competition, on its pick row (#763).
	pickRecordMs: 2500,
	pickRecordFadeMs: 200,
	captionDelayMs: 480,
	captionEnterMs: 120,
	ease: [0.23, 1, 0.32, 1] as [number, number, number, number],
};
