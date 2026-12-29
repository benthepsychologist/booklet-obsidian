/*
 * A note that cannot be opened as a booklet, said the same way by the Booklet view and the Design view: why, and the way back to
 * the note's Markdown.
 *
 * Effects: none
 */

/** Draws the refusal into `into`, with its button back to Markdown. */
export function drawRefusal(into: HTMLElement, words: string | null, showMarkdown: () => void): void {
	const box = into.createDiv({ cls: "booklet-refusal" });
	box.createEl("p", { text: words ?? "This note cannot be opened as a booklet." });
	const back = box.createEl("button", { text: "Show Markdown", cls: "mod-cta" });
	back.addEventListener("click", showMarkdown);
}
