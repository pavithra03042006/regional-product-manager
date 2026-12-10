import { z } from "zod";
import sanitizeHtml from "sanitize-html";

export const REGION_CODES = ["us", "uk", "eu", "au"];

// ---------- Publish rules (strict) ----------
const publishSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Product Title is required")
      .max(150, "Product Title cannot exceed 150 characters"),
    description: z
      .string()
      .trim()
      .min(1, "Product Description is required")
      .max(50000, "Description cannot exceed 50,000 characters"),
    seoTitle: z
      .string()
      .trim()
      .max(70, "SEO Title cannot exceed 70 characters")
      .optional(),
    seoDescription: z
      .string()
      .trim()
      .max(160, "SEO Description cannot exceed 160 characters")
      .optional(),
  })
  .strict();

// ---------- Draft rules (looser: fields can be empty) ----------
const draftSchema = z
  .object({
    title: z
      .string()
      .trim()
      .max(150, "Product Title cannot exceed 150 characters")
      .optional(),
    description: z
      .string()
      .trim()
      .max(50000, "Description cannot exceed 50,000 characters")
      .optional(),
    seoTitle: z
      .string()
      .trim()
      .max(70, "SEO Title cannot exceed 70 characters")
      .optional(),
    seoDescription: z
      .string()
      .trim()
      .max(160, "SEO Description cannot exceed 160 characters")
      .optional(),
  })
  .strict();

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
  if (result.valid) {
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
    if (!text.trim())
      return {
        valid: false,
        errors: { description: ["Product Description must contain text"] },
      };
  }
  return result;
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
