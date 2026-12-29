// Check 103 of plugin-check.js: broken notes, in the real app, through both views.
// A made-up note holds a choice with no options, its saved answer, and a question that can be answered. The Booklet view lists the line
// with why and draws the rest; answering the other question leaves the broken line and its saved answer byte for byte; the Design view
// shows the question marked "Not drawn" with the same words. A second note is marked "1.0": both views refuse it with the same words,
// each with a button back to Markdown, the Design view draws no page, and the file is not written.
// plugin-check.js hands this file what it shares (the Obsidian launcher, the report, the paths); it returns the check functions.
//
// Effects:
//   - reads: the made-up notes it wrote into the vault copy
//   - writes: two made-up notes into the vault copy
const fs = require("fs"), path = require("path");
const { quiet, kit } = require("./waits");

module.exports = function brokenChecks(env) {
  const { withApp, Check, BOOK, waitActiveType } = env;
  const DESIGN = ".workspace-leaf.mod-active .workspace-leaf-content[data-type='booklet-design']";
  const BROKEN = "Broken question.booklet.md", MARKER = "Other marker.booklet.md";
  const { shot, sha, open } = kit(env, BROKEN);
  const WHY = 'the choice "mood" has no options under it, so it is not drawn.';
  const note = `---
booklet: "0.21"
id: booklet-test/broken
title: Broken question
lang: en
---

> [!activity|a repeat] A

> [!choice|mood] Mood

> [!text|note] A note

%%
> [!records]

\`\`\`booklet draft a
{ "mood": 2 }
\`\`\`
%%
`;
  const other = `---
booklet: "1.0"
id: booklet-test/other-marker
title: Other marker
lang: en
---

> [!activity|a] A

> [!text|note] A note
`;
  const design = async o => {
    await o.evaluate(async () => { await app.plugins.plugins.booklet.setMode(app.workspace.activeLeaf, "design"); });
    if (!(await waitActiveType(o, "booklet-design", 8000))) throw new Error("the Design view did not open");
  };
  /** The words of the elements under `sel` that take room on the screen. */
  const seen = (o, sel) => o.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map(e => e.textContent), sel);

  async function check103() {
    const c = new Check(103, "broken notes in both views: a choice with no options is listed and left out by the Booklet view and marked by the Design view, its line and saved answer kept; a note with another marker is refused by both with the same words and a way back to Markdown");
    await withApp("c103", async (o, vault) => {
      await o.page.setViewportSize({ width: 1280, height: 900 });
      const file = path.join(vault, BROKEN), markerFile = path.join(vault, MARKER);
      fs.writeFileSync(file, note);
      fs.writeFileSync(markerFile, other);

      await open(o, BROKEN);
      const listed = await o.evaluate(sel => [...document.querySelectorAll(sel + " .booklet-problems li")].map(l => l.textContent), BOOK);
      const line = note.split("\n").findIndex(l => l.includes("[!choice|mood]")) + 1;
      c.ok(listed.includes(`Line ${line}: ${WHY}`), "the Booklet view lists the line and why: " + JSON.stringify(listed));
      c.ok(await o.evaluate(sel => !document.querySelector(sel + ' [data-booklet-q="mood"]'), BOOK), "and does not draw the question");
      await o.page.locator(BOOK + ' [data-booklet-q="note"] input, ' + BOOK + ' [data-booklet-q="note"] textarea').first().fill("made up words");
      await quiet(o);
      // the words are on disk, not only in the app
      for (let k = 0; k < 150 && !fs.readFileSync(file, "utf8").includes("made up words"); k++) await o.page.waitForTimeout(100);
      const after = fs.readFileSync(file, "utf8");
      c.ok(after.slice(0, after.indexOf("%%")) === note.slice(0, note.indexOf("%%")), "above the records the file is byte for byte as it was");
      c.ok(after.includes("made up words"), "the other answer is saved");
      c.ok(/"mood": ?2/.test(after), "the saved answer of the question that is not drawn stays");
      await shot(o, "c103-broken-booklet");

      await design(o);
      await o.page.waitForSelector(DESIGN + " .booklet-design-page", { timeout: 10000 });
      const card = o.page.locator(DESIGN + " .booklet-design-card[data-kind='activity'] .booklet-design-card-open").first();
      if (await card.count()) await card.click();
      await o.page.waitForSelector(DESIGN + " .booklet-design-notdrawn", { timeout: 10000 });
      const marks = await seen(o, DESIGN + " .booklet-design-notdrawn");
      c.ok(marks.includes("Not drawn: " + WHY), "the Design view shows it marked, with the same words: " + JSON.stringify(marks));
      const now = fs.readFileSync(file, "utf8");
      c.ok(now === after, "and drawing it wrote nothing");
      await shot(o, "c103-broken-design");

      const before = sha(markerFile);
      await o.evaluate(() => { const ls = []; app.workspace.iterateRootLeaves(l => { ls.push(l); }); ls.forEach(l => l.detach()); });
      await open(o, MARKER);
      const said = await seen(o, BOOK + " .booklet-refusal p");
      c.ok(said.length === 1 && said[0].includes("booklet: 1.0"), "the Booklet view refuses it: " + JSON.stringify(said));
      c.ok(JSON.stringify(await seen(o, BOOK + " .booklet-refusal button")) === JSON.stringify(["Show Markdown"]), "with a button back to Markdown");
      await shot(o, "c103-marker-booklet");
      await design(o);
      await o.page.waitForSelector(DESIGN + " .booklet-refusal", { timeout: 10000 });
      c.ok(JSON.stringify(await seen(o, DESIGN + " .booklet-refusal p")) === JSON.stringify(said), "the Design view says the same words");
      c.ok(await o.evaluate(sel => !document.querySelector(sel + " .booklet-design-page, " + sel + " .booklet-design-slot"), DESIGN), "and draws no page and no place to add");
      await shot(o, "c103-marker-design");
      await o.page.locator(DESIGN + " .booklet-refusal button").click();
      c.ok(await waitActiveType(o, "markdown", 8000), "its button shows the Markdown");
      c.ok(sha(markerFile) === before, "the file is as it was");
    });
    return c;
  }

  return { 103: check103 };
};
