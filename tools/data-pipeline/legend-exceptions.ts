export interface LegendException {
	action: "include" | "exclude";
	reason: string;
}

// Exact Leaguepedia identities, never a case-insensitive handle match.
export const legendExceptions = new Map<string, LegendException>([
	[
		"Ning",
		{
			action: "include",
			reason: "Campeón y MVP de Worlds 2018 con pocas temporadas en liga top.",
		},
	],
	[
		"Froggen",
		{
			action: "include",
			reason: "Referente histórico de la liga europea sin grandes títulos.",
		},
	],
	[
		"Smeb",
		{
			action: "include",
			reason:
				"Leyenda de la lista de control con 24,5 puntos, justo por debajo del corte de 25.",
		},
	],
]);

/**
 * Official competitions outside the leagues the pipeline knows, whose picks
 * still count for a legend's last year.
 */
export const legendPickExceptions = [
	{
		league: "LPL All-Star 2022",
		reason:
			"Leaguepedia fecha el All-Star de 2022 en 2023 y lo clasifica como torneo secundario: sin él, el último año de algunos jugadores de la LPL no tendría campeones.",
	},
] as const;
