import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        // One row: the title and its one-line subtitle, the actions beside it.
        "flex items-end gap-3 px-4 pt-[calc(var(--safe-top)+1.25rem)] pb-4 md:pt-(--gutter) md:pr-(--gutter) md:pl-0",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <h1 className="ui-title text-[1.75rem] leading-tight font-semibold tracking-tight md:text-[2rem]">{title}</h1>
        {/* One line, always – keep subtitles short enough for a phone (~50 characters). */}
        {subtitle && <p className="mt-0.5 truncate text-[0.95rem] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("px-4 pb-8 md:pr-(--gutter) md:pb-(--gutter) md:pl-0", className)}>{children}</div>;
}

/**
 * Phones: the page is exactly the screen above the tab bar and never scrolls
 * itself – the list inside scrolls, and its "add" row stays at the bottom,
 * near the thumb.
 */
export function FillPage({ underBar = false, children }: { underBar?: boolean; children: React.ReactNode }) {
  return (
    // Clipped (not scrolled), with room for the cards' shadows to show above the tab bar.
    // `underBar`: a list runs on under the floating tab bar, to the screen's edge (its
    // scrolling part keeps `FILL_SCROLL_END` free at the end) – as on the pages that scroll whole.
    <div
      className={cn(
        "flex flex-col max-md:overflow-clip max-md:[overflow-clip-margin:1.5rem] md:block",
        underBar ? "max-md:-mb-(--page-bottom) max-md:h-dvh" : "max-md:h-[calc(100dvh-var(--page-bottom))]",
      )}
    >
      {children}
    </div>
  );
}

/** End of the scrolling part of an `underBar` page: clear of the tab bar and the + button. */
export const FILL_SCROLL_END = "max-md:pb-[calc(var(--page-bottom)+5.5rem)]";

/** Body of a `FillPage`: on phones it takes the remaining height. */
export const FILL_BODY = "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:flex-col max-md:pb-0";
