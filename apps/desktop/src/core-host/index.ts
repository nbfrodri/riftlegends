// Entry of the core's utilityProcess: the only authority over the sessions.
import { createCoreHost } from "./host";

/** The value of `--name=value` among the arguments main forks the core with. */
const argument = (name: string) =>
	process.argv
		.find((arg) => arg.startsWith(`--${name}=`))
		?.slice(name.length + 3);

const host = createCoreHost({
	careers: argument("careers"),
	gameVersion: argument("game-version"),
});

// In arrival order: an export answers once its copy is written (#810).
process.parentPort.on("message", (event) => {
	void host
		.handle(event.data)
		.then((reply) => process.parentPort.postMessage(reply));
});
