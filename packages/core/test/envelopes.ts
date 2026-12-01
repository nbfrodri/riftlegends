import type { seasonDispatcher } from "../competition/handlers";
import type { draftDispatcher } from "../draft/index";

// Envelopes as the tests build them, with the kind and payload they name.
// The host parses them first; the tests skip that to reach the core's own
// checks, so they assert the type instead.
export type DraftCommand = Parameters<typeof draftDispatcher.handle>[1];
export type DraftQuery = Parameters<typeof draftDispatcher.query>[1];
export type SeasonCommand = Parameters<typeof seasonDispatcher.handle>[1];
export type SeasonQuery = Parameters<typeof seasonDispatcher.query>[1];
