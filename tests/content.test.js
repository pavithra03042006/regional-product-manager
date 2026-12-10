import test from "node:test";
import assert from "node:assert/strict";
import {
  validateForDraft,
  validateForPublish,
} from "../app/utils/validateProduct.server.js";

for (const description of [
  "<img>",
  "<p><br></p>",
  "<p>&nbsp;</p>",
  "<script>unused</script>",
]) {
  test(`publish requires visible text after cleaning ${description}`, () => {
    assert.equal(
      validateForPublish({ title: "Boots", description }).valid,
      false,
    );
    assert.equal(validateForDraft({ title: "Boots", description }).valid, true);
  });
}
test("publish preserves allowed text and formatting", () => {
  assert.equal(
    validateForPublish({ title: "Boots", description: "<b>Blue &amp; red</b>" })
      .data.description,
    "<b>Blue &amp; red</b>",
  );
});
