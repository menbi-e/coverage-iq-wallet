"use client";

import type { ComponentProps, ReactNode } from "react";
import { useActionState, useEffect, useId, useRef } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form";
import { Button } from "./button";

type FieldProps = {
  name: string;
  label: string;
  hint?: string;
} & Pick<
  ComponentProps<"input">,
  "type" | "autoComplete" | "defaultValue" | "maxLength" | "inputMode"
>;

/** A form that shows its own errors, keeps what was typed and shows progress. */
export function ActionForm({
  action,
  fields = [],
  submitLabel,
  pendingLabel,
  submitVariant,
  children,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields?: FieldProps[];
  submitLabel: string;
  pendingLabel: string;
  submitVariant?: "primary" | "outline";
  children?: ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});
  const form = useFocusOnProblem(state);

  return (
    <form ref={form} action={formAction} noValidate className="flex flex-col gap-6">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.success && <Notice tone="success">{state.success}</Notice>}
      {fields.map(({ defaultValue, ...field }) => (
        <Field
          key={field.name}
          {...field}
          defaultValue={state.values?.[field.name] ?? defaultValue}
          error={state.fieldErrors?.[field.name]}
        />
      ))}
      {children}
      <SubmitButton label={submitLabel} pendingLabel={pendingLabel} variant={submitVariant} />
    </form>
  );
}

/** After sending, puts the cursor in the first field with a problem. */
export function useFocusOnProblem(state: FormState) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.fieldErrors) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [state]);
  return form;
}

function Field({ name, label, hint, error, type = "text", ...input }: FieldProps & { error?: string }) {
  // Unique even when two forms on a page have a field with the same name.
  const id = useId();
  const describedBy =
    [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") ||
    undefined;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`min-h-12 w-full rounded-none border bg-white px-4 text-base ${
          error ? "border-danger" : "border-ink/50"
        }`}
        {...input}
      />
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

function SubmitButton({
  label,
  pendingLabel,
  variant,
}: {
  label: string;
  pendingLabel: string;
  variant?: "primary" | "outline";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant={variant} disabled={pending} className="w-full">
      {pending ? pendingLabel : label}
    </Button>
  );
}

const NOTICE_COLORS = {
  error: "border-danger text-danger",
  success: "border-ok text-ok",
  warning: "border-accent text-ink",
  info: "border-ink text-ink",
};

export function Notice({ tone, children }: { tone: keyof typeof NOTICE_COLORS; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`border bg-white p-4 ${NOTICE_COLORS[tone]}`}
    >
      {children}
    </p>
  );
}
