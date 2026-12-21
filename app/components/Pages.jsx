import { useLoaderData, useLocation } from "react-router";

// Ask for one extra row so the final page never needs a separate count query.
export const PAGE_SIZE = 20;

export function pageNumber(request) {
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000000)
    throw new Response("Invalid page number", { status: 400 });
  return page;
}

export function displayDate(value) {
  return new Date(value).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

export default function Pages() {
  const { page, hasNext } = useLoaderData();
  const { pathname } = useLocation();
  if (page === 1 && !hasNext) return null;
  return (
    <s-stack direction="inline" alignItems="center" gap="base">
      {page > 1 && (
        <s-link href={`${pathname}?page=${page - 1}`}>Previous page</s-link>
      )}
      <s-text>Page {page}</s-text>
      {hasNext && (
        <s-link href={`${pathname}?page=${page + 1}`}>Next page</s-link>
      )}
    </s-stack>
  );
}
