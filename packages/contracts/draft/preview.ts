import type { Role } from "./index";
import type { MatchContent } from "./match";

// What `match.preview` answers: what the next game already counts with (#1783).

export interface PreviewPlayer {
	id: string;
	handle: string;
	role: Role;
	/** The attribute that counts, 0 to 100. */
	value: number;
}

/** Who has the most and the least of an attribute; `worst` is null when all have the same. */
export interface PreviewExtremes {
	best: PreviewPlayer;
	worst: PreviewPlayer | null;
}

/** The attributes that count under pressure; null when they do not in this game. */
export interface PreviewTeam {
	id: string;
	name: string;
	experience: PreviewExtremes | null;
	resilience: PreviewExtremes | null;
}

export type PreviewPhase = "early" | "mid" | "late";
export type PreviewContest =
	"lane" | "jungle" | "fight" | "objective" | "siege";

export interface PreviewScore {
	/** Fixed point: only to compare. */
	total: number;
	/** The three that weigh the most, strongest first. */
	causes: { key: string; points: number }[];
}

export interface PreviewRow<Part extends string> {
	part: Part;
	own: PreviewScore;
	rival: PreviewScore;
}

export interface MatchPreview {
	stage: "regular" | "playoffs" | "final" | "international";
	/** The user's team first. */
	teams: [PreviewTeam, PreviewTeam];
	/** Of the rival. */
	coach: MatchContent["teams"][number]["coach"];
	blueSide: number;
	/** The coach who adapts after losing the last game, and the contest he fixes. */
	adaptation: { team: string; rating: number; contest: PreviewContest } | null;
	/** Once drafted, with the user's plan. The rival's plan never counts: it is not known. */
	profile: {
		phases: PreviewRow<PreviewPhase>[];
		contests: PreviewRow<PreviewContest>[];
	} | null;
}
