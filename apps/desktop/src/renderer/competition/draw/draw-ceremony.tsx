import type { DrawView } from "@rift-legends/contracts";
import { Button } from "@rift-legends/ui-kit/components/button";
import { cn } from "@rift-legends/ui-kit/lib/utils";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../../assets/league-logo";
import type { TeamNames } from "../bracket/bracket-card";
import { competitionLogoId, competitionName } from "../names";
import {
	drawnAt,
	lastStep,
	relaxedByDestination,
	slotsAt,
} from "./ceremony-model";
import { Destination, TeamTile } from "./ceremony-parts";
import { originName, reasonText, ruleText, stepText } from "./ceremony-text";

// The draw ceremony (plan 33, #713): pots or tiers on the left, groups or
// first-round series on the right, one ball per «Next». A step that breaks a
// rule says why and marks its destination with the warning border (D2). No
// sound (D3) and, until #714, no motion.

/** Where the ceremony was opened from: the advance continues, the hub closes. */
export type CeremonyEnd = "continue" | "close";

export interface CeremonyNames {
	team: (id: string) => TeamNames;
	/** «Grupo A», or the name of a first-round series. */
	destination: (id: string) => string;
}

export function DrawCeremony({
	competition,
	draw,
	names,
	end,
	onClose,
}: {
	competition: string;
	draw: DrawView;
	names: CeremonyNames;
	end: CeremonyEnd;
	onClose: () => void;
}) {
	const { t } = useTranslation();
	const ids = useId();
	const dialog = useRef<HTMLDialogElement>(null);
	const nextButton = useRef<HTMLButtonElement>(null);
	const endButton = useRef<HTMLButtonElement>(null);
	const pressedBackdrop = useRef(false);
	const [placed, setPlaced] = useState(0);
	const [skipped, setSkipped] = useState(false);
	const total = draw.steps.length;
	const done = placed >= total;

	useEffect(() => {
		const current = dialog.current;
		const previous = document.activeElement;
		current?.showModal();
		nextButton.current?.focus({ preventScroll: true });
		return () => {
			current?.close();
			if (previous instanceof HTMLElement)
				previous.focus({ preventScroll: true });
		};
	}, []);
	useEffect(() => {
		if (done) endButton.current?.focus({ preventScroll: true });
	}, [done]);

	const slots = useMemo(() => slotsAt(draw, placed), [draw, placed]);
	const drawn = useMemo(() => drawnAt(draw, placed), [draw, placed]);
	const reasons = useMemo(() => relaxedByDestination(draw), [draw]);
	const last = lastStep(draw, placed);
	const name = (id: string | null) =>
		id ? names.team(id).name : t("competition.ceremony.empty");
	const origin = (number: number) => {
		const found = draw.origins.find((o) => o.number === number);
		return found ? originName(t, draw, found) : String(number);
	};
	const lastText =
		last &&
		stepText(t, draw, {
			origin: origin(last.origin),
			team: name(last.team),
			destination: names.destination(last.destination),
		});
	const stepReasons = done ? [] : (last?.relaxed ?? []);
	const result = () =>
		draw.destinations
			.map(({ id }) =>
				t("competition.ceremony.result", {
					destination: names.destination(id),
					teams: (slots.get(id) ?? []).map(name).join(", "),
				}),
			)
			.join(". ");
	const announcement = skipped
		? `${t("competition.ceremony.done")}. ${result()}`
		: lastText
			? [lastText, ...(last?.relaxed ?? []).map((r) => reasonText(t, r))].join(
					". ",
				)
			: "";

	const next = () => setPlaced((n) => Math.min(n + 1, total));
	const skip = () => {
		setPlaced(total);
		setSkipped(true);
	};
	const title = t(`competition.ceremony.title.${draw.kind}`);
	const competitionText = competitionName(t, competition);

	return (
		<dialog
			ref={dialog}
			aria-label={t("competition.ceremony.label", {
				title,
				competition: competitionText,
			})}
			onCancel={(event) => event.preventDefault()}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.preventDefault();
					if (done) onClose();
					else skip();
				} else if (
					(event.key === "Enter" || event.key === " ") &&
					!(event.target instanceof HTMLButtonElement) &&
					!done
				) {
					event.preventDefault();
					next();
				}
			}}
			onPointerDown={(event) => {
				pressedBackdrop.current = event.target === event.currentTarget;
			}}
			onClick={(event) => {
				if (
					end === "close" &&
					pressedBackdrop.current &&
					event.target === event.currentTarget
				)
					onClose();
			}}
			className="m-auto h-[min(86dvh,820px)] max-h-none w-[min(92vw,1360px)] max-w-none overflow-hidden border border-line bg-panel p-0 text-text backdrop:bg-black/65"
		>
			<div className="flex h-full flex-col">
				<header className="flex items-center gap-[clamp(12px,1.4vw,20px)] border-line border-b px-[clamp(18px,2vw,36px)] py-[clamp(12px,2vh,22px)]">
					<LeagueLogo
						id={competitionLogoId(competition)}
						name={competitionText}
						className="size-[clamp(36px,6vh,56px)]"
					/>
					<div className="min-w-0">
						<h2 className="font-bold font-display text-[clamp(20px,3.4vh,32px)] uppercase leading-none tracking-heading">
							{title}
						</h2>
						<p className="mt-[clamp(4px,0.8vh,8px)] text-[clamp(13px,1.9vh,16px)] text-muted">
							{ruleText(t, draw)}
						</p>
					</div>
				</header>
				<div className="grid min-h-0 flex-1 grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-[clamp(18px,2vw,40px)] px-[clamp(18px,2vw,36px)] py-[clamp(12px,2.2vh,24px)]">
					<section
						aria-label={t(`competition.ceremony.origins.${draw.kind}`)}
						className="flex min-h-0 flex-col gap-[clamp(12px,2.6vh,24px)]"
					>
						{draw.origins.map((row) => {
							const heading = `${ids}-origin-${row.number}`;
							return (
								<div key={row.number} className="flex flex-col gap-1.5">
									<h3
										id={heading}
										className="font-semibold text-[13px] text-muted uppercase"
									>
										{originName(t, draw, row)}
									</h3>
									<ul aria-labelledby={heading} className="flex gap-2">
										{row.teams.map((id) =>
											drawn.has(id) ? (
												<li
													key={id}
													aria-hidden="true"
													className="h-[clamp(32px,5.4vh,44px)] min-w-0 max-w-44 flex-1 rounded-control border border-line border-dashed"
												/>
											) : (
												<TeamTile
													key={id}
													id={id}
													team={names.team(id)}
													origin
													className="max-w-44 flex-1"
												/>
											),
										)}
									</ul>
								</div>
							);
						})}
					</section>
					<section
						className={cn(
							"grid min-h-0 content-start gap-[clamp(10px,1.6vh,18px)]",
							"grid-cols-2",
						)}
					>
						{draw.destinations.map(({ id }) => {
							const row = slots.get(id) ?? [];
							const warned = done
								? reasons.get(id)
								: last?.destination === id && stepReasons.length
									? stepReasons
									: undefined;
							return (
								<Destination
									key={id}
									kind={draw.kind}
									title={names.destination(id)}
									slots={row}
									label={(team) => (team ? names.team(team) : undefined)}
									emptyText={t("competition.ceremony.empty")}
									seriesLabel={t("competition.ceremony.seriesTeams", {
										series: names.destination(id),
										a: name(row[0] ?? null),
										b: name(row[1] ?? null),
									})}
									lastTeam={
										!skipped && last?.destination === id ? last.team : undefined
									}
									warned={warned}
									reasons={
										done ? (warned ?? []).map((r) => reasonText(t, r)) : []
									}
								/>
							);
						})}
					</section>
				</div>
				<footer className="flex items-center gap-[clamp(14px,1.6vw,28px)] border-line border-t px-[clamp(18px,2vw,36px)] py-[clamp(10px,1.8vh,18px)]">
					<div aria-hidden="true" className="min-w-0 flex-1 text-[15px]">
						<p className="truncate">
							{skipped ? t("competition.ceremony.done") : lastText}
						</p>
						{stepReasons.map((rule) => (
							<p key={rule} className="truncate text-[13px] text-warn">
								{reasonText(t, rule)}
							</p>
						))}
					</div>
					<p className="shrink-0 text-muted tabular-nums">
						{placed === 0
							? t("competition.ceremony.ready", { total })
							: t("competition.ceremony.count", { n: placed, total })}
					</p>
					{done ? (
						<Button ref={endButton} onClick={onClose}>
							{t(`competition.ceremony.${end}`)}
						</Button>
					) : (
						<div className="flex shrink-0 gap-2">
							{total - placed > 1 && (
								<Button variant="secondary" onClick={skip}>
									{t("competition.ceremony.skip")}
								</Button>
							)}
							<Button ref={nextButton} onClick={next}>
								{t("competition.ceremony.next")}
							</Button>
						</div>
					)}
					<p role="status" aria-live="polite" className="sr-only">
						{announcement}
					</p>
				</footer>
			</div>
		</dialog>
	);
}
