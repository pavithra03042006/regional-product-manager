import { z } from "zod";
import sanitizeHtml from "sanitize-html";
import { EDITOR_REGIONS } from "./regions.js";
import { LIMITS } from "./validateFields.js";

export const REGION_CODES = Object.keys(EDITOR_REGIONS);

function textField(name, label) {
  const limit = LIMITS[name];
  const max = limit.toLocaleString("en-US");
  return z
    .string()
    .trim()
    .max(limit, `${label} cannot exceed ${max} characters`);
}

// Drafts may be incomplete. Publishing also requires a title and description.
const title = textField("title", "Product Title");
const description = textField("description", "Description");
const fields = z.strictObject({
  title,
  description,
  seoTitle: textField("seoTitle", "SEO Title").optional(),
  seoDescription: textField("seoDescription", "SEO Description").optional(),
});
const draftSchema = fields.partial();
const publishSchema = fields.extend({
  title: title.min(1, "Product Title is required"),
  description: description.min(1, "Product Description is required"),
});

export function sanitizeDescription(html) {
  return sanitizeHtml(html, {
    allowedTags: ["p", "b", "i", "strong", "em", "ul", "ol", "li", "br", "a"],
    allowedAttributes: { a: ["href"] },
  });
}

function run(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    return { valid: false, errors: result.error.flatten().fieldErrors };
  }
  const data = { ...result.data };
  if (data.description)
    data.description = sanitizeDescription(data.description);
  return { valid: true, data };
}

export function validateForPublish(input) {
  const result = run(publishSchema, input);
  if (!result.valid) return result;

  // The sanitizer decodes entities before providing text to the filter.
  let text = "";
  sanitizeHtml(result.data.description, {
    allowedTags: [],
    allowedAttributes: {},
    textFilter(value) {
      text += value;
      return value;
    },
  });
  if (text.trim()) return result;
  return {
    valid: false,
    errors: { description: ["Product Description must contain text"] },
  };
}

export function validateForDraft(input) {
  return run(draftSchema, input);
}

// Shopify product IDs look like: gid://shopify/Product/1234567890
export function isValidProductId(id) {
  return typeof id === "string" && /^gid:\/\/shopify\/Product\/\d+$/.test(id);
}

export function isValidRegion(code) {
  return REGION_CODES.includes(code);
}
