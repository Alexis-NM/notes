"use client";

import { useEffect } from "react";
import { followKeyboard } from "./place";

/** A phone's keyboard, measured for the styles as it comes and goes. */
export function PhoneKeyboard() {
  useEffect(followKeyboard, []);
  return null;
}
