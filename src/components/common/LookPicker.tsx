// Colour swatches + icon grid, shared by the wallet and category sheets.
"use client";

import { useTranslations } from "next-intl";
import { CategoryIcon, ICON_NAMES } from "@/components/entries/CategoryIcon";

export const COLORS = [
  "#16a34a", "#0284c7", "#7c3aed", "#db2777", "#dc2626", "#ea580c",
  "#ca8a04", "#0891b2", "#4f46e5", "#b45309", "#e2136e", "#64748b",
  "#65a30d", "#059669", "#0d9488", "#2563eb", "#1d4ed8", "#9333ea",
  "#c026d3", "#e11d48", "#f43f5e", "#f59e0b", "#a8a29e", "#be123c",
];

interface Props {
  color: string;
  icon: string;
  onChange: (v: { color?: string; icon?: string }) => void;
  colors?: string[];
  icons?: string[];
}

export function LookPicker({ color, icon, onChange, colors = COLORS, icons = ICON_NAMES }: Props) {
  const t = useTranslations("manage");
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={t("color")} className="grid grid-cols-6 gap-1">
        {colors.map((c, i) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={c === color}
            aria-label={t("colorN", { n: i + 1 })}
            onClick={() => onChange({ color: c })}
            className="flex size-11 items-center justify-center rounded-md"
          >
            <span
              className="size-8 rounded-md"
              style={{ background: c, outline: c === color ? `2px solid ${c}` : undefined, outlineOffset: 2 }}
            />
          </button>
        ))}
      </div>
      <div role="radiogroup" aria-label={t("icon")} className="grid grid-cols-6 gap-1">
        {icons.map((name, i) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={name === icon}
            aria-label={t("iconN", { n: i + 1 })}
            onClick={() => onChange({ icon: name })}
            className="flex min-h-11 items-center justify-center rounded-lg aria-checked:ring-2 aria-checked:ring-primary"
          >
            <CategoryIcon name={name} color={name === icon ? color : undefined} />
          </button>
        ))}
      </div>
    </div>
  );
}
