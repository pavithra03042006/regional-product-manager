import { useEffect, useRef, useState } from "react";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { loadEditor, submitEditor } from "../utils/editor.server";
import { checkFields, editableFields, LIMITS } from "../utils/validateFields";
import { editorUrl, EDITOR_REGIONS } from "../utils/regions";

export const loader = loadEditor;
export const action = submitEditor;

export default function Editor() {
  const { productId, region, productTitle, published, publishedInfo, draft } =
    useLoaderData();
  const { data, state, submit } = useFetcher();
  const navigate = useNavigate();
  const busy = state !== "idle";
  const result =
    data?.productId === productId && data?.region === region ? data : null;

  const working = draft ?? published;
  const digest = publishedInfo?.digest ?? "";
  const [fields, setFields] = useState(() => editableFields(working));
  const [base, setBase] = useState({ digest, draft });
  const [confirming, setConfirming] = useState(false);
  const [tryPublish, setTryPublish] = useState(false);

  // Keep unsaved edits and their original version while the same page refreshes.
  const subject = `${productId}|${region}`;
  const formKey = `${subject}|${draft?.updatedAt ?? "published"}|${digest}`;
  const editing = useRef(null);
  const priorResult = useRef(null);
  useEffect(() => {
    const justSaved = data !== priorResult.current && result?.ok;
    priorResult.current = data;
    if (editing.current === subject && !justSaved) return;
    editing.current = null;
    setFields(editableFields(working));
    setBase({ digest, draft });
    setConfirming(false);
    // Only a new version, product, region or action response should reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey, data]);

  const draftErrors = checkFields(fields);
  const publishErrors = tryPublish ? checkFields(fields, "publish") : null;
  const errors = publishErrors ?? draftErrors;
  const hasErrors = Object.keys(draftErrors).length > 0;

  function fieldProps(name) {
    return {
      value: fields[name],
      error: errors[name] ?? result?.errors?.[name]?.[0],
      details: `${fields[name].length}/${LIMITS[name]}`,
      onInput(event) {
        editing.current = subject;
        const value = event.currentTarget.value;
        setFields((current) => ({ ...current, [name]: value }));
      },
    };
  }

  function send(intent, values = {}) {
    submit({ intent, productId, region, ...values }, { method: "post" });
  }

  function saveDraft() {
    if (!hasErrors) send("save", fields);
  }

  function publish() {
    setTryPublish(true);
    const issues = publishErrors ?? checkFields(fields, "publish");
    if (Object.keys(issues).length) return;
    send("publish", {
      baseDigest: base.digest,
      draftId: String(base.draft?.id ?? ""),
      draftUpdatedAt: base.draft?.updatedAt ?? "",
      ...fields,
    });
  }

  function discardDraft() {
    setConfirming(false);
    setTryPublish(false);
    send("discard");
  }

  function changeRegion(e) {
    navigate(editorUrl(productId, e.currentTarget.value));
  }

  return (
    <s-page heading={`Edit: ${productTitle}`}>
      <s-section>
        <s-link href="/app/products">← Back to products</s-link>
      </s-section>

      <s-section heading="Region">
        <s-select label="Region" value={region} onChange={changeRegion}>
          {Object.entries(EDITOR_REGIONS).map(([code, label]) => (
            <s-option key={code} value={code}>
              {label}
            </s-option>
          ))}
        </s-select>
        <s-text>
          {region === "us"
            ? "Published data comes from the normal Shopify product fields."
            : `Published data comes from the regional.${region} metafield. It stays empty until the first publish.`}
        </s-text>
        <s-text>Unsaved changes are lost when you change the region.</s-text>
        {region !== "us" && (
          <s-text>
            {publishedInfo?.version
              ? `Published version: ${publishedInfo.version} (updated ${publishedInfo.updatedAt})`
              : "Nothing published for this region yet."}
          </s-text>
        )}
      </s-section>

      {draft && (
        <s-banner tone="info">
          You are editing a saved draft. It is not live yet.
        </s-banner>
      )}
      {result?.ok && <s-banner tone="success">{result.message}</s-banner>}
      {result?.error && <s-banner tone="critical">{result.error}</s-banner>}

      <s-section heading="Product information">
        <s-stack direction="block" gap="base">
          <s-text-field label="Product Title" {...fieldProps("title")} />
          <s-text-area
            label="Product Description (HTML)"
            rows={8}
            {...fieldProps("description")}
          />
          <s-text-field label="SEO Title" {...fieldProps("seoTitle")} />
          <s-text-area
            label="SEO Description"
            rows={3}
            {...fieldProps("seoDescription")}
          />
        </s-stack>
      </s-section>

      {confirming && (
        <s-banner tone="warning" heading="Discard this draft?">
          <s-text>
            Your saved draft will be deleted. Shopify will not be changed.
          </s-text>

          <s-stack direction="inline" gap="base">
            <s-button tone="critical" onClick={discardDraft}>
              Yes, discard
            </s-button>
            <s-button onClick={() => setConfirming(false)}>Cancel</s-button>
          </s-stack>
        </s-banner>
      )}

      <s-section>
        <s-stack direction="inline" gap="base">
          <s-button
            variant="primary"
            onClick={saveDraft}
            loading={busy}
            disabled={hasErrors || busy}
          >
            Save Draft
          </s-button>

          <s-button onClick={publish} disabled={hasErrors || busy}>
            Publish
          </s-button>
          {draft && (
            <s-button
              tone="critical"
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              Discard Draft
            </s-button>
          )}
        </s-stack>
      </s-section>
    </s-page>
  );
}
