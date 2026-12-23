"use client";

import { useState } from "react";
import { MAX_IMAGE_BYTES } from "@/lib/images";
import { FieldBox } from "./review-form";

/** Picks one image. Checks the size here, because a large file never reaches us. */
export function ImageField({ name, label, hint }: { name: string; label: string; hint: string }) {
  const [isTooLarge, setTooLarge] = useState(false);
  return (
    <FieldBox
      name={name}
      label={label}
      hint={hint}
      problem={isTooLarge ? "This image is larger than 4 MB. Please use a smaller one." : undefined}
    >
      {({ className, ...props }) => (
        <input
          {...props}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className={`${className} py-2 file:mr-4 file:min-h-7 file:border file:border-ink file:bg-paper file:px-3 file:font-semibold`}
          onChange={(event) => {
            const large = (event.target.files?.[0]?.size ?? 0) > MAX_IMAGE_BYTES;
            setTooLarge(large);
            if (large) event.target.value = "";
          }}
        />
      )}
    </FieldBox>
  );
}
