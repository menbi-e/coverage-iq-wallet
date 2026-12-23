import { getT } from "@/lib/i18n/server";
import { ButtonLink } from "./button";

/** Reads ?page= and never returns a silly number. */
export const readPage = (value: unknown) =>
  Math.min(Math.max(Math.trunc(Number(value)) || 1, 1), 100_000);

/** Previous and Next. Keeps the other parts of the web address. */
export async function Pager({
  path,
  query,
  page,
  hasNext,
  label,
}: {
  path: string;
  query?: URLSearchParams;
  page: number;
  hasNext: boolean;
  label: string;
}) {
  const t = await getT();
  if (page === 1 && !hasNext) return null;
  const href = (target: number) => {
    const next = new URLSearchParams(query);
    if (target > 1) next.set("page", String(target));
    return next.size ? `${path}?${next}` : path;
  };
  return (
    <nav aria-label={label} className="flex flex-wrap gap-4">
      {page > 1 && (
        <ButtonLink variant="outline" href={href(page - 1)}>
          {t("Previous")}
        </ButtonLink>
      )}
      {hasNext && (
        <ButtonLink variant="outline" href={href(page + 1)}>
          {t("Next")}
        </ButtonLink>
      )}
    </nav>
  );
}
