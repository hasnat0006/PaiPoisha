"use client";

// More tab: Account (sign-in, sync), Wallets, Categories, the settings of spec §8 (language — digits follow it —, theme, month start day), add to home screen, the iPhone Shortcut guide,
// suggest a feature, and (admins only) the admin dashboard.
import { CalendarDays, ChevronRight, Landmark, Languages, Shapes, ShieldCheck, SunMoon, Wallet } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { notify } from "@/components/common/notify";
import { SwitchKnob } from "@/components/common/SwitchKnob";
import { AdminLink } from "@/components/feedback/AdminLink";
import { SuggestFeature } from "@/components/feedback/SuggestFeature";
import { AccountSection } from "@/components/sync/AccountSection";
import { ShortcutGuide } from "@/components/sync/IosShortcut";
import { HomeScreenGuide } from "@/components/shell/HomeScreenGuide";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { Theme } from "@/db/types";
import { useEntries } from "@/features/entries/useEntries";
import { saveSettings, setMonthStartDay } from "@/features/settings/settingsActions";
import { useLocale } from "@/i18n/provider";
import { toBanglaDigits } from "@/lib/money";

// Development builds only: the production build drops this branch, so the demo code is never shipped.
const DemoDataSection =
  process.env.NODE_ENV === "development" ? dynamic(() => import("@/components/dev/DemoDataSection").then((m) => m.DemoDataSection), { ssr: false }) : null;

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

const row = "flex min-h-14 w-full items-center gap-3 px-4 text-left text-base";

export default function MorePage() {
  const t = useTranslations();
  const { locale, setLocale, ready, banglaDigits } = useLocale();
  const { resolvedTheme, setTheme } = useTheme();
  const state = useEntries(ready ? t("entries.cashWallet") : null);
  const saveError = () => notify.error(t("common.saveError"));
  const showDay = (d: number) => (banglaDigits ? toBanglaDigits(String(d)) : String(d));
  const changeStartDay = (day: number) => setMonthStartDay(day, locale).catch(saveError);
  const changeLanguage = () => {
    const l = locale === "bn" ? "en" : "bn";
    setLocale(l);
    saveSettings({ bangla_digits: l === "bn" }, l).catch(saveError);
  };
  const changeTheme = (id: Theme) => {
    setTheme(id);
    saveSettings({ theme: id }, locale).catch(saveError);
  };
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-xl font-semibold">{t("nav.more")}</h1>
      <AccountSection row={row} />
      <ul className="divide-y rounded-xl border">
        <li>
          <Link href="/wallets/" className={row}>
            <Wallet className="size-5" aria-hidden />
            <span className="flex-1">{t("wallets.title")}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        </li>
        <li>
          <Link href="/categories/" className={row}>
            <Shapes className="size-5" aria-hidden />
            <span className="flex-1">{t("categories.title")}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        </li>
        <li>
          <Link href="/savings/" className={row}>
            <Landmark className="size-5" aria-hidden />
            <span className="flex-1">{t("savings.title")}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        </li>
        <li>
          <button type="button" role="switch" aria-checked={locale === "bn"} className={row} onClick={changeLanguage}>
            <Languages className="size-5" aria-hidden />
            <span className="flex-1">{t("settings.language")}</span>
            <span className="text-muted-foreground">{locale === "bn" ? t("settings.bangla") : t("settings.english")}</span>
            <SwitchKnob on={locale === "bn"} />
          </button>
        </li>
        <li>
          {/* resolvedTheme is unknown in the static HTML; wait for mount */}
          <button type="button" role="switch" aria-checked={ready && resolvedTheme === "dark"} className={row} onClick={() => changeTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            <SunMoon className="size-5" aria-hidden />
            <span className="flex-1">{t("settings.darkMode")}</span>
            <SwitchKnob on={ready && resolvedTheme === "dark"} />
          </button>
        </li>
        <li>
          <div className={row}>
            <CalendarDays className="size-5" aria-hidden />
            <span className="flex-1">{t("settings.monthStart")}</span>
            <Select value={String(state.status === "ready" ? state.startDay : 1)} disabled={state.status !== "ready"} onValueChange={(d) => d && changeStartDay(Number(d))}>
              <SelectTrigger aria-label={t("settings.monthStart")} className="min-h-11 w-20 px-3 text-base tabular-nums">
                {showDay(state.status === "ready" ? state.startDay : 1)}
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="max-h-[min(var(--available-height),20rem)]">
                {DAYS.map((d) => (
                  <SelectItem key={d} value={String(d)} className="min-h-11 text-base tabular-nums">{showDay(d)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </li>
        <HomeScreenGuide className={row} />
        <ShortcutGuide className={row} />
        <li>
          <SuggestFeature className={row} />
        </li>
        <li>
          <Link href="/privacy/" className={row}>
            <ShieldCheck className="size-5" aria-hidden />
            <span className="flex-1">{t("privacy.title")}</span>
            <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      </ul>
      <AdminLink className={row} />
      {DemoDataSection && <DemoDataSection row={row} />}
    </main>
  );
}
