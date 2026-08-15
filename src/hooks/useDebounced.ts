"use client";

import { useEffect, useState } from "react";

/**
 * Returns `value` delayed by `delay` ms. Used so the (fairly heavy) walkthrough
 * and quantization tables do not re-render on every keystroke, while the raw
 * input field itself stays perfectly responsive.
 */
export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);

  return debounced;
}
