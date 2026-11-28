import type { Response } from "@rift-legends/contracts";
import type { Fact, Session } from "@rift-legends/core";

export const SCHEMA_VERSION = 0;

export interface CareerMeta {
	readonly gameVersion: string;
	readonly contentVersion: number;
	readonly simVersion: number;
}

export type Snapshot<S> = (state: S) => { state: string; gameDate: string };

export interface CommandRecord {
	readonly position: number;
	readonly state: string;
	readonly gameDate: string;
	readonly last: NonNullable<Session<unknown>["last"]>;
}

export interface CareerStore {
	load(): {
		meta: CareerMeta & { schemaVersion: number; gameDate: string };
		content: unknown;
		position: number;
		state: string;
		last: NonNullable<Session<unknown>["last"]>;
	};
	save(record: CommandRecord): void;
	close(): void;
}

const todo = (): never => {
	throw new Error("not implemented");
};

export const createCareer = (
	_path: string,
	_career: { meta: CareerMeta; content: object; record: CommandRecord },
): CareerStore => todo();

export const openCareer = (_path: string): CareerStore => todo();

export const recordOf = <S>(
	_session: Session<S>,
	_snapshot: Snapshot<S>,
): CommandRecord => todo();

export const persistCommand = <S, C>(
	_store: CareerStore,
	_handle: (
		session: Session<S>,
		command: C,
	) => { session: Session<S>; response: Response<Fact> },
	_session: Session<S>,
	_command: C,
	_snapshot: Snapshot<S>,
): { session: Session<S>; response: Response<Fact> } => todo();
