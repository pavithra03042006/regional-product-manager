// Only destinations receive sync jobs. The master is also available in the editor.
export const REGION_NAMES = {
  uk: "United Kingdom",
  eu: "European Union",
  au: "Australia",
};
export const REGIONS = Object.keys(REGION_NAMES);
export const EDITOR_REGIONS = { us: "US (Master store)", ...REGION_NAMES };

export function editorUrl(productId, region = "us") {
  return `/app/editor?productId=${encodeURIComponent(productId)}&region=${region}`;
}
