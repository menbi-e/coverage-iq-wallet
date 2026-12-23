"use client";

import Form from "next/form";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useT } from "@/components/language";
import { MAX_COMPARED, MIN_COMPARED } from "@/lib/compare";
import { Button } from "./button";

const Picked = createContext<{ ids: string[]; toggle: (id: string) => void }>({ ids: [], toggle: () => {} });

/** Lets the client tick 2 or 3 publications in the list inside it. */
export function ComparePicker({ children }: { children: ReactNode }) {
  const t = useT();
  const [ids, setIds] = useState<string[]>([]);
  const toggle = (id: string) =>
    setIds((old) => (old.includes(id) ? old.filter((item) => item !== id) : [...old, id]));

  return (
    <Picked value={{ ids, toggle }}>
      {children}
      {ids.length > 0 && (
        <Form
          action="/publications/compare"
          className="sticky bottom-(--sila-bar,0px) -mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border border-ink bg-white p-4"
        >
          <p role="status">
            {ids.length < MIN_COMPARED ? t("1 picked. Pick 1 or 2 more to compare.") : t.n("picked", ids.length)}
          </p>
          {ids.map((id) => (
            <input key={id} type="hidden" name="id" value={id} />
          ))}
          {ids.length >= MIN_COMPARED && <Button type="submit">{t.n("compare_publications", ids.length)}</Button>}
        </Form>
      )}
    </Picked>
  );
}

export function CompareCheckbox({ id, name }: { id: string; name: string }) {
  const t = useT();
  const { ids, toggle } = useContext(Picked);
  const isPicked = ids.includes(id);
  const isFull = !isPicked && ids.length >= MAX_COMPARED;
  return (
    <label className={`flex min-h-11 items-center gap-3 font-semibold ${isFull ? "text-muted" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={isPicked}
        disabled={isFull}
        onChange={() => toggle(id)}
        className="size-5 accent-accent"
      />
      {isFull ? t("3 is the most") : t("Compare")}
      <span className="sr-only"> <bdi>{name}</bdi></span>
    </label>
  );
}
