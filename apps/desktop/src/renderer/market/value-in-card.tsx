import type { MoneyRange } from "@rift-legends/contracts";
import { Tooltip } from "@rift-legends/ui-kit/components/tooltip";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LeagueLogo } from "../assets/league-logo";
import { useCareerSession } from "../careers/career-session";
import type { DatabasePlayer } from "../database/database-filters";
import { PlayerPortrait } from "../draft/board/player-card";
import { EstimatedText } from "../estimated-mark";
import { valueCentre } from "../market-rows";
import { useMarketRows, useMarketStaff } from "./market-data";
import { placeAmong, rivalsOf, type ValuedRow } from "./rivals";
import { ValueFigure } from "./value-figure";
import { useMoneyRange } from "./value-text";

// The value in the card of a player or of someone of the staff (plan 30, U6):
// only in a career, wherever the card opens from.

const Label = ({ children }: { children: ReactNode }) => (
	<span className="text-[clamp(13px,2vh,17px)] text-muted leading-none">
		{children}
	</span>
);

/** Outside a career nobody has a value, and there may be no core to ask. */
const InCareer = ({ children }: { children: ReactNode }) =>
	useCareerSession() ? children : null;

type PlayerProps = {
	player: DatabasePlayer;
	players: readonly DatabasePlayer[];
};

export const PlayerValue = (props: PlayerProps) => (
	<InCareer>
		<PlayerWorth {...props} />
	</InCareer>
);

export const StaffValue = ({ id }: { id: string }) => (
	<InCareer>
		<StaffWorth id={id} />
	</InCareer>
);

function PlayerWorth({ player, players }: PlayerProps) {
	const { t } = useTranslation();
	const { rows } = useMarketRows(players);
	const own = rows.find(({ id }) => id === player.id);
	if (!own?.market) return null;
	const { value } = own.market;
	const rivals = rivalsOf(own, rows);
	const figure = <ValueFigure person={{ player: player.id }} value={value} />;
	const label = <Label>{t("market.column.value")}</Label>;
	if (rivals.length === 0)
		return (
			<div className="grid justify-items-center gap-[clamp(6px,1.2vh,12px)] self-center">
				{label}
				{figure}
			</div>
		);
	return (
		<div className="grid w-[clamp(300px,27vw,460px)] shrink-0 gap-[clamp(6px,1.2vh,12px)] self-center">
			{label}
			<div className="flex items-baseline justify-between gap-3">
				{figure}
				<Place own={own} value={value} rivals={rivals} />
			</div>
			<Rivals own={own} value={value} rivals={rivals} />
		</div>
	);
}

/** «2.º ADC» of his league, marked when the ranges leave it open. */
function Place({
	own,
	value,
	rivals,
}: {
	own: DatabasePlayer;
	value: MoneyRange;
	rivals: readonly ValuedRow[];
}) {
	const { t } = useTranslation();
	if (!own.league) return null;
	const { place, sure } = placeAmong(
		value,
		rivals.filter(({ id }) => id !== own.id).map(({ market }) => market.value),
	);
	const text = t("market.rivals.place", {
		place,
		role: t(`market.role.${own.role}`),
	});
	return (
		<span className="inline-flex items-center gap-2 whitespace-nowrap text-[clamp(13px,2vh,17px)]">
			{sure ? (
				<span>{text}</span>
			) : (
				<EstimatedText why={t("market.rivals.tied")}>{text}</EstimatedText>
			)}
			<span className="inline-flex items-center gap-1.5 text-muted">
				<span aria-hidden="true" className="inline-flex">
					<LeagueLogo
						id={own.league}
						name={own.league}
						className="size-[1.25em]"
					/>
				</span>
				{own.league}
			</span>
		</span>
	);
}

/** Everybody's photo where their value is, from nothing to the dearest. */
function Rivals({
	own,
	value,
	rivals,
}: {
	own: DatabasePlayer;
	value: MoneyRange;
	rivals: readonly ValuedRow[];
}) {
	const { t } = useTranslation();
	const { short, spoken } = useMoneyRange();
	const top = Math.max(...rivals.map(({ market }) => market.value.max));
	const at = (dollars: number) => `${(100 * dollars) / top}%`;
	return (
		<div className="relative h-[clamp(34px,5.6vh,54px)] border-line border-b">
			<i
				aria-hidden="true"
				className="absolute inset-y-0 bg-action/25"
				style={{ left: at(value.min), width: at(value.max - value.min) }}
			/>
			<ul
				aria-label={t("market.rivals.label", {
					role: t(`market.role.${own.role}`),
				})}
			>
				{rivals.map((rival) => {
					const { id, handle, market } = rival;
					const isOwn = id === own.id;
					return (
						<li
							key={id}
							aria-label={`${handle}: ${spoken(market.value)}`}
							className="absolute bottom-1 -translate-x-1/2 hover:z-20 data-own:z-10"
							data-own={isOwn || undefined}
							style={{ left: at(valueCentre(market.value)) }}
						>
							<Tooltip focusable heading={handle} content={short(market.value)}>
								<span className="block">
									<PlayerPortrait
										id={id}
										handle={handle}
										size={
											isOwn
												? "h-[clamp(29px,4.8vh,46px)] w-[clamp(24px,3.9vh,37px)] outline-2 outline-action"
												: "h-[clamp(22px,3.6vh,34px)] w-[clamp(18px,2.9vh,28px)]"
										}
									/>
								</span>
							</Tooltip>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

function StaffWorth({ id }: { id: string }) {
	const { t } = useTranslation();
	const { data } = useMarketStaff();
	const value = data?.find(({ staff }) => staff === id)?.value;
	if (!value) return null;
	return (
		<div className="grid justify-items-center gap-[clamp(6px,1.2vh,12px)] self-center">
			<Label>{t("market.column.value")}</Label>
			<ValueFigure person={{ staff: id }} value={value} />
		</div>
	);
}
