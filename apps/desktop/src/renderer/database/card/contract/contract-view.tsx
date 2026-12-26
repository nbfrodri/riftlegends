import {
	DECISION_FACTORS,
	PLAYER_PERSONALITIES,
} from "@rift-legends/contracts";
import { useActiveSeason } from "../../../competition/active-season";
import { CoreErrorMessage } from "../../../core";
import type { DatabasePlayer } from "../../database-filters";
import { type ContractFile, type Reason, useContract } from "./contract-data";
import { ContractTalks } from "./contract-talks";
import { ContractTerms } from "./contract-terms";
import { Options, type OptionsProps } from "./options";
import { Scene } from "./scene";
import { useTalks } from "./talks";

// The contract in the card of a player (plan 17, F1 to F3; #1885): on the left
// what he minds of the user's club and beside it his contract and what he
// costs, or the detail of what the wheel lights. With something to answer, the
// view is of that instead (#1620).

export function ContractView({
	player,
	players,
	first,
}: {
	player: DatabasePlayer;
	players: readonly DatabasePlayer[];
	/** The offer to start on, when there are several. */
	first?: string | undefined;
}) {
	const contract = useContract(player, players);
	const { talks, error } = useTalks(player.id);
	const season = useActiveSeason().data;
	const failed = contract.error ?? error;
	if (failed) return <CoreErrorMessage error={failed} />;
	const { file } = contract;
	if (!file || !talks || !season) return null;
	return (
		<ContractTalks
			key={player.id}
			file={file}
			talks={talks}
			season={season}
			first={first}
		>
			{(props) => <Still {...props} file={file} />}
		</ContractTalks>
	);
}

/** What he minds without anybody to compare: only how much. */
const unweighed = ({ player }: ContractFile): Reason[] => {
	const { weights } = PLAYER_PERSONALITIES[player.market.personality];
	return DECISION_FACTORS.map((factor) => ({
		factor,
		weight: weights[factor],
		effect: 0,
		estimated: false,
	}));
};

/** With nothing to answer. */
function Still(
	props: Omit<OptionsProps, "club"> & { readonly titleId: string },
) {
	const { file, titleId } = props;
	const { club } = file;
	return (
		<>
			<Scene
				file={file}
				reasons={club?.outlook.reasons ?? unweighed(file)}
				titleId={titleId}
			>
				<ContractTerms file={file} />
			</Scene>
			{club && <Options {...props} club={club} />}
		</>
	);
}
