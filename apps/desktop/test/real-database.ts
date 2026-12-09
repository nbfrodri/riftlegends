import {
	CONTRACT_VERSION,
	type ContentDatabase,
	contentDatabase,
} from "@rift-legends/contracts";
import {
	draftDispatcher,
	draftStateWith,
	loadRealContent,
	openSession,
	packagedDraftContent,
	packagedMatchContent,
} from "@rift-legends/core";

/** The database of the real content, as the core gives it to the screens. */
export function realDatabase(): ContentDatabase {
	const { draft, match } = loadRealContent();
	const session = openSession(
		1,
		draftStateWith(packagedDraftContent, packagedMatchContent, {
			real: () => ({ content: draft, match }),
		}),
	);
	const result = draftDispatcher.query(session, {
		v: CONTRACT_VERSION,
		kind: "content.database",
		sessionId: 1,
		params: { content: "real" },
	});
	if (!result.ok) throw new Error(JSON.stringify(result));
	return contentDatabase.parse(result.view);
}
