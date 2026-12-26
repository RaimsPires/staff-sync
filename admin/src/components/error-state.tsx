import Link from "next/link";
import type { ReactNode } from "react";
import { buttonStyles } from "@/components/ui/button";

/** A short message in place of a page that cannot be shown: title, explanation, what to do next. */
export function ErrorState({ title, body, home, children }: { title: string; body: string; home: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="m-0 text-2xl font-semibold tracking-tight text-text">{title}</h1>
      <p className="m-0 max-w-[420px] text-[14px] text-text-2">{body}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {children}
        <Link href="/" className={buttonStyles({ variant: "secondary" })}>{home}</Link>
      </div>
    </div>
  );
}
