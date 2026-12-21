export const LIMITS = {
  title: 150,
  description: 50000,
  seoTitle: 70,
  seoDescription: 160,
};

// Keep draft IDs, timestamps and version metadata out of the form fields.
export function editableFields(data) {
  return {
    title: data?.title ?? "",
    description: data?.description ?? "",
    seoTitle: data?.seoTitle ?? "",
    seoDescription: data?.seoDescription ?? "",
  };
}

export function checkFields(fields, mode = "draft") {
  const errors = {};
  const title = fields.title.trim();
  const description = fields.description.trim();
  const seoTitle = fields.seoTitle.trim();
  const seoDescription = fields.seoDescription.trim();

  if (title.length > LIMITS.title)
    errors.title = `Product Title cannot exceed ${LIMITS.title} characters`;
  if (description.length > LIMITS.description)
    errors.description = `Description cannot exceed ${LIMITS.description} characters`;
  if (seoTitle.length > LIMITS.seoTitle)
    errors.seoTitle = `SEO Title cannot exceed ${LIMITS.seoTitle} characters`;
  if (seoDescription.length > LIMITS.seoDescription)
    errors.seoDescription = `SEO Description cannot exceed ${LIMITS.seoDescription} characters`;

  if (mode === "publish") {
    if (!title) errors.title = "Product Title is required";
    if (!description) errors.description = "Product Description is required";
    else if (typeof document !== "undefined") {
      const template = document.createElement("template");
      template.innerHTML = description;
      template.content
        .querySelectorAll("script, style, textarea, option")
        .forEach((el) => el.remove());
      if (!template.content.textContent.trim())
        errors.description = "Product Description must contain text";
    }
  }

  return errors;
}
