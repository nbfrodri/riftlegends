import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTrigger,
} from "../components/alert-dialog";

afterEach(cleanup);

function Example({
	onConfirm = () => {},
	disabled = false,
}: {
	onConfirm?: () => void;
	disabled?: boolean;
}) {
	return (
		<AlertDialog>
			<AlertDialogTrigger variant="secondary" disabled={disabled}>
				Clear cache
			</AlertDialogTrigger>
			<AlertDialogContent
				title="Clear the cache?"
				description="The game downloads it again."
			>
				<AlertDialogCancel>Cancel</AlertDialogCancel>
				<AlertDialogAction onClick={onConfirm}>Clear</AlertDialogAction>
			</AlertDialogContent>
		</AlertDialog>
	);
}

test("the trigger opens a named alert dialog with its description and focus on Cancel", async () => {
	const user = userEvent.setup();
	render(<Example />);
	expect(screen.queryByRole("alertdialog")).toBeNull();
	await user.click(screen.getByRole("button", { name: "Clear cache" }));
	const dialog = await screen.findByRole("alertdialog", {
		name: "Clear the cache?",
	});
	expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
	expect(
		document.getElementById(dialog.getAttribute("aria-describedby") ?? "")
			?.textContent,
	).toBe("The game downloads it again.");
	await waitFor(() =>
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Cancel" }),
		),
	);
});

test("Cancel and Escape close without confirming; focus returns to the trigger", async () => {
	const onConfirm = vi.fn();
	const user = userEvent.setup();
	render(<Example onConfirm={onConfirm} />);
	const trigger = screen.getByRole("button", { name: "Clear cache" });
	await user.click(trigger);
	await user.click(await screen.findByRole("button", { name: "Cancel" }));
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	await waitFor(() => expect(document.activeElement).toBe(trigger));

	await user.click(trigger);
	await screen.findByRole("alertdialog");
	await user.keyboard("{Escape}");
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
	expect(onConfirm).not.toHaveBeenCalled();
});

test("the action confirms once and closes the dialog", async () => {
	const onConfirm = vi.fn();
	const user = userEvent.setup();
	render(<Example onConfirm={onConfirm} />);
	await user.click(screen.getByRole("button", { name: "Clear cache" }));
	await user.click(await screen.findByRole("button", { name: "Clear" }));
	expect(onConfirm).toHaveBeenCalledOnce();
	await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

test("a disabled trigger does not open the dialog", async () => {
	const user = userEvent.setup();
	render(<Example disabled />);
	const trigger = screen.getByRole("button", { name: "Clear cache" });
	expect(trigger.hasAttribute("disabled")).toBe(true);
	await user.click(trigger);
	expect(screen.queryByRole("alertdialog")).toBeNull();
});

test("Caja look: the trigger and the buttons use the shared Button styles with a press state", async () => {
	const user = userEvent.setup();
	render(<Example />);
	const trigger = screen.getByRole("button", { name: "Clear cache" });
	expect(trigger.className.split(/\s+/)).toEqual(
		expect.arrayContaining(["press", "cursor-pointer"]),
	);
	await user.click(trigger);
	const action = await screen.findByRole("button", { name: "Clear" });
	expect(action.className.split(/\s+/)).toEqual(
		expect.arrayContaining(["press", "bg-action"]),
	);
});

test("a body sits between the description and the buttons (#809)", async () => {
	const user = userEvent.setup();
	render(
		<AlertDialog>
			<AlertDialogTrigger>Backups</AlertDialogTrigger>
			<AlertDialogContent
				title="Backups"
				description="One a month."
				body={<ul aria-label="Copies" />}
			>
				<AlertDialogCancel>Close</AlertDialogCancel>
			</AlertDialogContent>
		</AlertDialog>,
	);
	await user.click(screen.getByRole("button", { name: "Backups" }));
	const dialog = await screen.findByRole("alertdialog", { name: "Backups" });
	const list = screen.getByRole("list", { name: "Copies" });
	const close = screen.getByRole("button", { name: "Close" });
	expect(dialog.contains(list)).toBe(true);
	const description = screen.getByText("One a month.");
	const follows = (a: Node, b: Node) =>
		Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
	expect(follows(description, list)).toBe(true);
	expect(follows(list, close)).toBe(true);
});
