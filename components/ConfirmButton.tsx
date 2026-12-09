"use client";

import { type ComponentProps, useState } from "react";

/** A button that asks once more, in place, before acting: for what cannot be undone. */
export function ConfirmButton({
  children,
  confirm,
  onConfirm,
  ...props
}: Omit<ComponentProps<"button">, "onClick" | "type"> & {
  confirm: string;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      {...props}
      data-asking={asking || undefined}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) {
          setAsking(false);
          onConfirm();
        } else {
          setAsking(true);
        }
      }}
      type="button"
    >
      {asking ? confirm : children}
    </button>
  );
}
