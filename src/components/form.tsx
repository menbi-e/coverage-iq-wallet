"use client";

import type { ComponentProps, ReactNode } from "react";
import { useActionState } from "react";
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
  fields,
  submitLabel,
  pendingLabel,
  children,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: FieldProps[];
  submitLabel: string;
  pendingLabel: string;
  children?: ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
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
      <SubmitButton label={submitLabel} pendingLabel={pendingLabel} />
    </form>
  );
}

function Field({ name, label, hint, error, type = "text", ...input }: FieldProps & { error?: string }) {
  const describedBy =
    [error && `${name}-error`, hint && `${name}-hint`].filter(Boolean).join(" ") ||
    undefined;

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={name} className="font-semibold">
        {label}
      </label>
      <input
        id={name}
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
        <p id={`${name}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className="w-full">
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function Notice({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`border bg-white p-4 ${
        tone === "error" ? "border-danger text-danger" : "border-ok text-ok"
      }`}
    >
      {children}
    </p>
  );
}
