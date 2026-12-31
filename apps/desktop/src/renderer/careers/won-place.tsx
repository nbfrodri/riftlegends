import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { type RefObject, useCallback, useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { type WonPlaces, wonPlaces } from "../competition/extra-places";
import { competitionLogoId, competitionName } from "../competition/names";
import type { SeasonOverview } from "../competition/season";
import { TeamCrest } from "../draft/team-crest";
import { useModalDialog } from "../modal-dialog";

// The place the user's league wins at Worlds once the MSI ends (plan 12, D1):
// a stop of «Continuar». Like the board meeting, the session keeps in the
// query cache what it has told; a reopened career has told what it knew, but
// for what the user's series on screen decided (`series-mark`, #2239).

export const toldPlacesKey = (session: number) => ["careerPlaces", session];

export function useWonPlace(
	session: number,
	season: SeasonOverview | undefined,
) {
	const client = useQueryClient();
	// Observed so the cache keeps it while the career's session lives.
	const { data: told } = useQuery<readonly string[]>({
		queryKey: toldPlacesKey(session),
		queryFn: skipToken,
		gcTime: Number.POSITIVE_INFINITY,
	});
	const places = season && wonPlaces(season);
	const key = places && `${season.year}/${places.event}`;
	const tell = useCallback(
		(keys: readonly string[]) =>
			client.setQueryData<readonly string[]>(
				toldPlacesKey(session),
				(known) => [...(known ?? []), ...keys],
			),
		[client, session],
	);
	const ready = season !== undefined;
	const isNews = !!key && !!told && !told.includes(key);
	const mine = places?.mine ?? false;
	useEffect(() => {
		if (!ready) return;
		if (!told) tell(key ? [key] : []);
		// Those of other leagues are an alert on Inicio, also after changing club.
		else if (isNews && !mine) tell([key]);
	}, [ready, told, key, isNews, mine, tell]);
	return {
		won: isNews && mine ? places : undefined,
		close: () => key && tell([key]),
	};
}

export function WonPlaceDialog({
	places: { event, by, leagues },
	teamName,
	fallback,
	onClose,
}: {
	places: WonPlaces;
	teamName: (id: string) => string;
	/** Takes the focus when what opened the dialog is gone. */
	fallback: RefObject<HTMLElement | null>;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const dialog = useRef<HTMLDialogElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const title = useId();
	const body = useId();
	useModalDialog(dialog, { first: button, fallback });
	const own = leagues.find(({ mine }) => mine);
	return (
		<dialog
			ref={dialog}
			aria-labelledby={title}
			aria-describedby={body}
			onCancel={(e) => {
				e.preventDefault();
				onClose();
			}}
			className="m-auto w-[min(92vw,640px)] max-w-none border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="grid gap-[clamp(14px,2.4vh,24px)] px-[clamp(20px,2.4vw,36px)] py-[clamp(18px,3vh,30px)]">
				<div className="flex items-center gap-4">
					<Logo id={event} className="size-14" />
					<h2
						id={title}
						className="font-bold font-display text-[clamp(20px,3.2vh,28px)] leading-tight tracking-[-0.03em]"
					>
						{t("career.places.title", {
							league: own?.league,
							event: competitionName(t, event),
						})}
					</h2>
				</div>
				<ul id={body} className="grid gap-[2px]">
					{leagues.map(({ league, team, champion, places, mine }) => (
						<li
							key={league}
							className="flex items-center gap-3 bg-surface px-4 py-[clamp(10px,1.6vh,14px)]"
						>
							<Logo id={league} className="size-9" />
							<span className="w-24 shrink-0 leading-tight">
								<b className="block font-bold text-[17px]">{league}</b>{" "}
								{mine && (
									<span className="block text-[13px] text-good">
										{t("career.places.mine")}
									</span>
								)}
							</span>{" "}
							<span className="flex min-w-0 flex-1 items-center gap-2.5 text-[15px] leading-tight">
								{team && (
									<>
										<TeamCrest
											id={team}
											name={teamName(team)}
											className="size-8 shrink-0"
										/>
										<span className="min-w-0">
											{t(
												champion
													? "career.places.champion"
													: "career.places.second",
												{
													team: teamName(team),
													by: competitionName(t, by),
												},
											)}
										</span>
									</>
								)}
							</span>{" "}
							<span
								className={cn(
									"shrink-0 font-semibold text-[15px] tabular-nums",
									!mine && "text-muted",
								)}
							>
								{t("career.places.teams", { count: places })}
							</span>
						</li>
					))}
				</ul>
				{own?.champion && (
					<p className="text-[14px] text-muted">
						{t("career.places.keep", {
							team: teamName(own.team ?? ""),
						})}
					</p>
				)}
			</div>
			<footer className="flex justify-end border-line border-t px-[clamp(20px,2.4vw,36px)] py-[clamp(12px,2vh,18px)]">
				<Button ref={button} onClick={onClose}>
					{t("career.places.close")}
				</Button>
			</footer>
		</dialog>
	);
}

/** Decorative: the text next to it names the competition. */
function Logo({ id, className }: { id: string; className: string }) {
	return (
		<span aria-hidden="true" className="shrink-0">
			<LeagueLogo id={competitionLogoId(id)} name="" className={className} />
		</span>
	);
}
