import type { DatabaseSync } from "node:sqlite";

/**
 * Runs `write` in one transaction, which a failure undoes whole. Inside
 * another one it is part of it: only the outer one commits.
 */
export const transaction = <T>(
	db: DatabaseSync,
	write: () => T,
	begin: "BEGIN IMMEDIATE" | "BEGIN" = "BEGIN IMMEDIATE",
): T => {
	if (db.isTransaction) return write();
	db.exec(begin);
	try {
		const result = write();
		db.exec("COMMIT");
		return result;
	} catch (error) {
		if (db.isTransaction) db.exec("ROLLBACK");
		throw error;
	}
};
