"use client";

import { useEffect } from "react";
import { followView, measureKeyboard } from "./place";

/** A phone's keyboard, measured for the styles as it comes and goes. */
export function PhoneKeyboard() {
  useEffect(() => {
    measureKeyboard();
    return followView(measureKeyboard);
  }, []);
  return null;
}
