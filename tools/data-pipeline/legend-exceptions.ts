export interface LegendException {
	action: "include" | "exclude";
	reason: string;
}

// Exact Leaguepedia identities, never a case-insensitive handle match.
export const legendExceptions = new Map<string, LegendException>([
	[
		"Imp",
		{
			action: "include",
			reason: "Campeón de Worlds 2014 sin título enlazado.",
		},
	],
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
]);
