"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { SegmentedControl, type SegmentOption } from "@/components/ui/segmented-control";
import { useTheme, type Theme } from "./use-theme";

const themes: SegmentOption<Theme>[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Auto", icon: Monitor },
];
const icons = themes.map((option) => ({ ...option, iconOnly: true }));

/** Light, dark, or whatever the device uses. */
export function ThemeControl({
  iconOnly = false,
  fill = false,
  className,
}: {
  iconOnly?: boolean;
  /** As wide as where it is. */
  fill?: boolean;
  className?: string;
}) {
  const { theme, setTheme } = useTheme();
  return (
    <SegmentedControl
      label="Appearance"
      options={iconOnly ? icons : themes}
      value={theme}
      onChange={setTheme}
      fill={fill}
      className={className}
    />
  );
}
