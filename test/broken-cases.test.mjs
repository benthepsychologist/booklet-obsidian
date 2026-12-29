/*
 * The shared cases of notes that hold something broken, or words out of bounds, or questions in callouts (the engine's
 * broken-cases.json), run through the plugin's two views as they are drawn on screen: the Booklet view draws what the case says is
 * drawn and lists why the rest is not, the Design view shows each of those marked, and a note refused for its marker is refused by
 * both with the same words and a way back to its Markdown.
 *
 * Effects:
 *   - reads: the shared cases and fixtures of the installed engine
 */
import { openView, click, typeInto, words } from "./dom.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakePane, openDesign } from "./design-harness.mjs";
import { core, norm } from "./helpers.mjs";
import { placePiece } from "./.build/view.mjs";

const engine = (name) => readFileSync(new URL(import.meta.resolve(`booklet-engine/test/${name}`)), "utf8");
const { cases } = JSON.parse(engine("broken-cases.json"));
/** A case's file is in the engine's repository, whose root is two folders above its cases. */
const root = new URL("../../", import.meta.resolve("booklet-engine/test/broken-cases.json"));
const textOf = (c) => (c.file ? readFileSync(new URL(c.file, root), "utf8") : c.text.join("\n") + "\n");
const named = (name) => textOf(cases.find((c) => c.name === name));

/** Every screen a Booklet view of `text` can be on: home, each module and each activity. */
const screensOf = (text) => {
	const book = core.parseBooklet(text);
	return [null, ...book.modules.map((m) => `module:${m.id}`), ...book.activities.map((a) => `activity:${a.scope}/${a.id}`)];
};

/** What the Booklet view draws of `text`, over all its screens: the words of each, the questions drawn and the refusal. */
async function booklet(text) {
	const out = { words: "", questions: new Set(), refusals: [], backs: 0 };
	for (const screen of screensOf(text)) {
		const v = openView(text, { screen });
		await v.settled();
		const el = v.view.contentEl;
		out.words += words(el) + " ";
		for (const q of el.querySelectorAll("[data-booklet-q]")) out.questions.add(q.getAttribute("data-booklet-q"));
		for (const r of el.querySelectorAll(".booklet-refusal")) {
			out.refusals.push(words(r.querySelector("p")));
			out.backs += [...r.querySelectorAll("button")].filter((b) => words(b) === "Show Markdown").length;
		}
		assert.equal(v.disk.writes, 0, "drawing writes nothing");
		v.close();
	}
	return out;
}

/** What the Design view draws of `text`, over every page of its navigator: the words of the marks on what is not drawn, one for each mark. */
function design(text) {
	const v = openDesign(text);
	const marks = new Map();
	const read = () => v.all(".booklet-design-notdrawn").forEach((m) => {
		const box = m.closest("[data-start]");
		const nth = [...m.parentElement.children].indexOf(m);
		marks.set(`${box?.getAttribute("data-start")} ${nth}`, words(m));
	});
	read();
	const entries = v.navLabels().length;
	for (let k = 0; k < entries; k++) {
		click(v.all(".booklet-design-nav-item")[k]);
		read();
	}
	assert.equal(v.disk.writes, 0, "drawing writes nothing");
	assert.equal(v.disk.text, text);
	v.close();
	return [...marks.values()];
}

for (const c of cases) {
	if (c.refused === "marker") {
		test(`shared case ${c.name}: both views refuse with the same words and the way back to Markdown, and neither offers an edit`, async () => {
			const text = textOf(c);
			const said = core.parseBooklet(text).refusal;
			const read = await booklet(text);
			assert.ok(read.refusals.length > 0 && read.refusals.every((r) => r === said), "the Booklet view's refusal");
			assert.equal(read.backs, read.refusals.length);
			assert.equal(read.questions.size, 0);
			const v = openDesign(text);
			assert.equal(words(v.el.querySelector(".booklet-refusal p")), said, "the Design view's refusal");
			assert.equal(words(v.el.querySelector(".booklet-refusal button")), "Show Markdown");
			click(v.el.querySelector(".booklet-refusal button"));
			assert.deepEqual(v.modes, ["markdown"]);
			assert.equal(v.el.querySelector(".booklet-design-page, .booklet-design-left, .booklet-design-slot, .booklet-design-editbox, textarea, input"), null, "nothing to edit with");
			assert.equal(v.disk.writes, 0);
			v.close();
			const pane = fakePane("Note.booklet.md", text);
			assert.equal(await placePiece({}, pane.editor, { text: "> [!text|new] New" }, null), null, "the panel places nothing");
			assert.deepEqual(pane.calls, []);
			assert.equal(core.panelModel(core.analyse(text), 0).refused, said, "the panel says why");
		});
		continue;
	}

	test(`shared case ${c.name}: the Booklet view draws what is drawn and lists why the rest is not; the Design view marks the rest`, async () => {
		const text = textOf(c);
		const read = await booklet(text);
		assert.deepEqual(read.refusals, []);
		assert.deepEqual([...read.questions].sort(), norm(c.questions).sort(), "the questions drawn");
		for (const [line, why] of c.notDrawn) assert.ok(read.words.includes(`Line ${line}: ${why}`), `the list names line ${line}`);
		for (const word of c.absent ?? []) assert.ok(!read.words.includes(word), `"${word}" is drawn`);
		for (const word of c.shown ?? []) assert.ok(read.words.includes(word), `"${word}" is not drawn`);
		const marks = design(text);
		for (const [, why] of c.notDrawn) {
			const of = (list) => list.filter((x) => x === why || x === `Not drawn: ${why}`).length;
			assert.ok(of(marks) >= of(c.notDrawn.map((x) => x[1])), `the Design view marks each: ${why}`);
		}
		if (!c.notDrawn.length) assert.equal(marks.length, 0);
	});

	if (c.answers)
		test(`shared case ${c.name}: an answer typed or picked in the Booklet view is saved and read back`, async () => {
			const text = textOf(c);
			const book = core.parseBooklet(text);
			const act = book.activities[0];
			const screen = `activity:${act.scope}/${act.id}`;
			const v = openView(text, { screen });
			await v.settled();
			const box = (id) => v.view.contentEl.querySelector(`[data-booklet-q="${id}"]`);
			for (const [id, value] of Object.entries(c.answers)) {
				if (typeof value === "number") click(box(id).querySelectorAll("button.booklet-choice")[value - 1]);
				else typeInto(box(id).querySelector("input, textarea"), value);
			}
			await v.settled(1500);
			const saved = core.parseBooklet(v.disk.text).records.answers[act.scope];
			for (const [id, value] of Object.entries(c.answers)) assert.deepEqual(norm(saved[id]), value);
			v.close();
		});
}

test("opening a note and answering another question leaves a question with no options, and its saved answer, byte for byte", async () => {
	let text = named("lint13-line-order");
	const [act] = core.parseBooklet(text).activities;
	text = core.setAnswer(text, act.scope, "mood", 2);
	const lines = text.split("\n");
	const broken = [lines[16], lines[18]];
	assert.match(broken[0], /\[!choice\|mood\]/);
	const v = openView(text, { screen: `activity:${act.scope}/${act.id}` });
	await v.settled();
	assert.equal(v.disk.text, text, "opening writes nothing");
	typeInto(v.view.contentEl.querySelector('[data-booklet-q="note"] input, [data-booklet-q="note"] textarea'), "another part");
	await v.settled(1500);
	const after = v.disk.text;
	assert.notEqual(after, text, "the other answer is saved");
	assert.deepEqual([after.split("\n")[16], after.split("\n")[18]], broken);
	assert.equal(after.slice(0, after.indexOf("%%")), text.slice(0, text.indexOf("%%")), "everything above the records is as it was");
	assert.ok(after.includes('"mood": 2') || after.includes('"mood":2'), "the saved answer stays");
	v.close();
});

test("a note refused for anything but its marker: the Design view says the Booklet view's refusal and stays open to repair it", async () => {
	const text = "---\nbooklet: \"0.21\"\ntitle: Twice\nlang: en\n---\n\n> [!activity|a] A\n\n> [!text|q] One\n\n> [!text|q] Two\n";
	const said = core.parseBooklet(text).refusal;
	assert.ok(said);
	const read = await booklet(text);
	assert.ok(read.refusals.every((r) => r === said) && read.refusals.length > 0);
	const v = openDesign(text);
	assert.ok(v.page(), "the page is drawn");
	assert.ok(v.all(".booklet-design-banner").some((b) => words(b) === said), "the same words");
	assert.equal(v.disk.writes, 0);
	v.close();
});
