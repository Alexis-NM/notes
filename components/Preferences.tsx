"use client";

import { useSyncExternalStore } from "react";
import {
  currentSettings,
  type Font,
  type Size,
  subscribeSettings,
  updateSettings,
} from "@/lib/settings";
import { MenuChoice } from "./Menu";

const font = () => currentSettings().font;
const size = () => currentSettings().size;

/**
 * Face and size of the text, as two rows of a menu. The theme has its own
 * knob, in the bar (components/DayNight.tsx).
 */
export function Preferences() {
  const settings = {
    font: useSyncExternalStore(subscribeSettings, font, (): Font => "sans"),
    size: useSyncExternalStore(subscribeSettings, size, (): Size => "m"),
  };
  return (
    <>
      <MenuChoice<Font>
        label="Police"
        onChange={(font) => updateSettings({ font })}
        options={[
          { label: "Sans", value: "sans" },
          { label: "Serif", value: "serif" },
          { label: "Mono", value: "mono" },
        ]}
        value={settings.font}
      />
      <MenuChoice<Size>
        label="Taille"
        onChange={(size) => updateSettings({ size })}
        options={[
          { label: "Petite", value: "s" },
          { label: "Moyenne", value: "m" },
          { label: "Grande", value: "l" },
        ]}
        value={settings.size}
      />
    </>
  );
}
