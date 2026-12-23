"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useT } from "@/components/language";
import type { FormState } from "@/lib/form";
import { AmountRow } from "./amount-row";
import { Button } from "./button";
import { Notice, useFocusOnProblem } from "./form";
import { INPUT } from "./input-style";

const Errors = createContext<Record<string, string>>({});

/**
 * A form in two steps: fill it in, then check exactly what will happen and
 * confirm. The server writes the second step, so it always shows real numbers.
 */
export function ReviewForm({
  action,
  submitLabel = "Check before saving",
  submitVariant,
  children,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  submitLabel?: string;
  submitVariant?: "primary" | "outline";
  children: ReactNode;
}) {
  const t = useT();
  const [state, dispatch, pending] = useActionState(action, {});
  // The review the person went back from.
  const [left, setLeft] = useState<FormState | null>(null);
  const review = left === state ? undefined : state.review;
  const form = useFocusOnProblem(state);
  // The button that was pressed is gone in the next step, so move along.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);

  return (
    <form
      ref={form}
      noValidate
      // Not action={dispatch}: that empties the form after every step.
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        formData.set("step", review ? "confirm" : "review");
        formData.set("expected", review?.expected ?? "");
        startTransition(() => dispatch(formData));
      }}
      className="max-w-xl"
    >
      <div hidden={Boolean(review)}>
        <div className="flex flex-col gap-6">
          <Errors value={state.fieldErrors ?? {}}>{children}</Errors>
          {state.error && <Notice tone="error">{state.error}</Notice>}
          {state.fieldErrors && <Notice tone="error">{t("Please check the marked fields.")}</Notice>}
          {!review && (
            <Button type="submit" variant={submitVariant} disabled={pending} className="w-full">
              {pending ? t("Checking...") : submitLabel}
            </Button>
          )}
        </div>
      </div>
      {review && (
        <section aria-label={t("Check and confirm")} className="border border-ink bg-white p-6 sm:p-8">
          <h2 ref={heading} tabIndex={-1} className="text-2xl">
            {review.title}
          </h2>
          <dl className="mt-6">
            {review.lines.map(([label, value]) => (
              <AmountRow key={label} label={label} value={value} />
            ))}
          </dl>
          <div className="mt-6 flex flex-col gap-4">
            {review.warnings?.map((warning) => (
              <Notice key={warning} tone="warning">
                {warning}
              </Notice>
            ))}
            <Button type="submit" disabled={pending} className="w-full">
              {pending ? t("Saving...") : review.confirm}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setLeft(state)} className="w-full">
              {t("Go back")}
            </Button>
          </div>
        </section>
      )}
    </form>
  );
}

type FieldProps = { name: string; label: string; hint?: string };

export function FieldBox({
  name,
  label,
  hint,
  problem,
  children,
}: FieldProps & {
  /** Found in the browser, before sending. */
  problem?: string;
  children: (props: {
    id: string;
    name: string;
    className: string;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const sent = useContext(Errors)[name];
  const error = problem ?? sent;
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {children({
        id,
        name,
        className: error ? INPUT.replace("border-ink/50", "border-danger") : INPUT,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  name,
  label,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "name" | "id" | "className">) {
  return (
    <FieldBox name={name} label={label} hint={hint}>
      {(props) => <input {...input} {...props} />}
    </FieldBox>
  );
}

export function TextAreaField({
  name,
  label,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"textarea">, "name" | "id" | "className">) {
  return (
    <FieldBox name={name} label={label} hint={hint}>
      {(props) => <textarea rows={3} {...input} {...props} className={`${props.className} py-3`} />}
    </FieldBox>
  );
}

export function SelectField({
  name,
  label,
  hint,
  ...input
}: FieldProps & Omit<ComponentProps<"select">, "name" | "id" | "className">) {
  return (
    <FieldBox name={name} label={label} hint={hint}>
      {(props) => <select {...input} {...props} />}
    </FieldBox>
  );
}
