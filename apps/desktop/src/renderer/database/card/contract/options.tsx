import { playerId } from "@rift-legends/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMoney } from "../../../money";
import { type ActionState, actionStates } from "./action-state";
import { Act, Acts } from "./acts";
import { ChemistryWarning } from "./chemistry-warning";
import { releaseCommand, wordsFor } from "./commands";
import type { Club, ContractFile } from "./contract-data";
import { postName } from "./posts";
import { useStateWords } from "./state-words";
import type { TalkProps } from "./talk-props";

// What the user can do with him when there is nothing to answer (plan 17, F2,
// F3 and K1 to K4; #1886). Releasing him has a cost, so it is asked twice.

export interface OptionsProps
	extends Pick<TalkProps<unknown>, "off" | "offer" | "answer"> {
	readonly file: ContractFile;
	readonly club: Club;
}

export function Options(props: OptionsProps) {
	const { file, club, off, offer } = props;
	const { t } = useTranslation();
	const words = useStateWords(file, club);
	const [releasing, setReleasing] = useState<"no" | "asked" | "back">("no");
	const isListed = file.person.market.status === "listed";
	const setListed = useListing(props, !isListed);
	if (releasing === "asked")
		return (
			<Release
				{...props}
				answer={(...given) => {
					setReleasing("no");
					props.answer(...given);
				}}
				onBack={() => setReleasing("back")}
			/>
		);
	const run = {
		sign: () => offer("offer"),
		renew: () => offer("offer"),
		clause: () => offer("clause"),
		sell: setListed,
		release: () => setReleasing("asked"),
	};
	const nameOf = (key: ActionState["key"]) => {
		if (key === "release") return t("contract.act.release", words.who);
		if (key !== "sell") return t(`contract.act.${key}`);
		return t(isListed ? "contract.act.unlist" : "contract.act.list");
	};
	return (
		<Acts label={t("contract.state.label")}>
			{actionStates(file, club.outlook.actions, words).map(
				({ key, text, note, warn = false, off: isRefused }) => (
					<Act
						key={key}
						main={key === "sign" || key === "renew"}
						off={off || isRefused}
						warn={warn}
						focused={key === "release" && releasing === "back"}
						note={
							<>
								{text}
								{note && (
									<>
										{" "}
										<span className="block">{note}</span>
									</>
								)}
							</>
						}
						onClick={run[key]}
					>
						{nameOf(key)}
					</Act>
				),
			)}
		</Acts>
	);
}

function useListing({ file, answer }: OptionsProps, listed: boolean) {
	const { t } = useTranslation();
	const { id, handle } = file.person;
	return () =>
		answer(
			{
				kind: "market.setListed",
				payload: { player: playerId.parse(id), listed },
			},
			() =>
				t(listed ? "contract.told.listed" : "contract.told.unlisted", {
					handle,
				}),
		);
}

function Release({
	file,
	club,
	off,
	answer,
	onBack,
}: OptionsProps & { onBack: () => void }) {
	const { t } = useTranslation();
	const { short } = useMoney();
	const { person } = file;
	const { handle } = person;
	const who = wordsFor(person);
	const post = person.kind === "staff" ? person.held : undefined;
	return (
		<>
			<ChemistryWarning file={file} />
			<Acts>
				<Act focused off={off} onClick={onBack}>
					{t("contract.answer.back")}
				</Act>
				{person.kind === "staff" && post && (
					<Act off={off} onClick={person.toPosts}>
						{t("contract.act.replace")}
					</Act>
				)}
				<Act
					main
					off={off}
					warn={!!post}
					note={[
						t("contract.act.releaseNote", {
							...who,
							amount: short(person.market.contract?.salary ?? 0),
						}),
						...(post ? [t("staff.vacated", { post: postName(post, t) })] : []),
					].join(" ")}
					onClick={() =>
						answer(releaseCommand(person), () =>
							t("contract.told.released", { handle }),
						)
					}
				>
					{t("contract.act.releaseFor", {
						...who,
						amount: short(club.outlook.actions.release?.cost ?? 0),
					})}
				</Act>
			</Acts>
		</>
	);
}
