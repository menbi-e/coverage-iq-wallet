"use client";

import { useState } from "react";
import { ReviewForm, SelectField, TextAreaField, TextField } from "@/components/review-form";
import { formatAed, parseAed, plainAed } from "@/lib/money";
import { STATUS_LABELS, STEPS, type Publication } from "@/lib/stories";
import { logPlacement } from "../actions";

export function PlacementForm({
  storyId,
  companies,
  companyId,
  publications,
}: {
  storyId: string;
  companies: { id: string; name: string }[];
  companyId: string;
  publications: Publication[];
}) {
  // Kept for as long as the page is open, so sending twice is still one story.
  const [id] = useState(storyId);
  const [publicationId, setPublicationId] = useState("");
  const [price, setPrice] = useState("");
  const [status, setStatus] = useState("requested");
  const publication = publications.find((item) => item.id === publicationId);
  const isOtherPrice = publication && price !== "" && parseAed(price) !== publication.price_fils;

  return (
    <ReviewForm action={logPlacement} submitLabel="Check the placement">
      <input type="hidden" name="story_id" value={id} />
      <SelectField name="company_id" label="Client" defaultValue={companyId}>
        <option value="">Choose one</option>
        {companies.map((company) => (
          <option key={company.id} value={company.id}>
            {company.name}
          </option>
        ))}
      </SelectField>
      <SelectField
        name="publication_id"
        label="Publication"
        value={publicationId}
        onChange={(event) => {
          setPublicationId(event.target.value);
          const chosen = publications.find((item) => item.id === event.target.value);
          setPrice(chosen ? plainAed(chosen.price_fils).replace(/\.00$/, "") : "");
        }}
      >
        <option value="">Choose one</option>
        {publications.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}, {formatAed(item.price_fils)}
          </option>
        ))}
      </SelectField>
      <TextField
        name="price"
        label="Price (AED)"
        inputMode="decimal"
        autoComplete="off"
        maxLength={12}
        value={price}
        onChange={(event) => setPrice(event.target.value)}
        hint="Before any discount."
      />
      {isOtherPrice && (
        <TextField
          name="price_reason"
          label="Reason for the other price (the client sees this)"
          maxLength={500}
        />
      )}
      <TextField name="title" label="Story title" maxLength={100} />
      <TextAreaField name="description" label="Short description" maxLength={1000} />
      <SelectField name="included_item" label="Use something included (optional)">
        <option value="">No, thanks</option>
        <option value="press_release">1 press release</option>
        <option value="bio">1 bio</option>
      </SelectField>
      <SelectField
        name="status"
        label="Status"
        value={status}
        onChange={(event) => setStatus(event.target.value)}
        hint={status === "live" ? "The credit is charged right away." : "The credit is put on hold."}
      >
        {STEPS.map((step) => (
          <option key={step} value={step}>
            {STATUS_LABELS[step]}
          </option>
        ))}
      </SelectField>
      {status === "live" && (
        <TextField
          name="live_url"
          label="Link to the live story"
          type="url"
          inputMode="url"
          maxLength={500}
          hint="Starts with https://"
        />
      )}
    </ReviewForm>
  );
}
