import { vi } from "@/i18n/vi";
import { cn } from "./ui";

export function ApagLogo({ className }: { className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-white shadow-md ring-1 ring-black/5", className ?? "size-12")}>
      <img src="/logo-apag.webp" alt="Logo APAG" className="size-[88%] object-contain" width={96} height={96} />
    </span>
  );
}

export function BrandLockup({ appName = vi.appName, light, compact }: { appName?: string; light?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <ApagLogo className={compact ? "size-10" : "size-12"} />
      <div className="leading-tight">
        <p className={cn("font-extrabold tracking-tight", compact ? "text-base" : "text-lg", light ? "text-white" : "text-ink")}>{appName}</p>
        <p className={cn("text-[11px] font-semibold uppercase tracking-wider", light ? "text-brand-200" : "text-muted")}>APAG Đà Nẵng</p>
      </div>
    </div>
  );
}

export function SchoolPill({ className }: { className?: string }) {
  return (
    <span className={cn("inline-block rounded-full bg-accent-gradient px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow", className)}>
      {vi.school}
    </span>
  );
}
