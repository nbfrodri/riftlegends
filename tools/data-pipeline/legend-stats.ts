import type { CargoRow, Client } from "./client.ts";

export async function acquireLegendStats(
	_client: Client,
	_year: number,
	_leagues: readonly string[],
): Promise<CargoRow[]> {
	return [];
}
