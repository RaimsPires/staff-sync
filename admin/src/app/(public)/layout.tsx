import { getTranslations } from "next-intl/server";
import Image from "next/image";
import Link from "next/link";
import { AuthToolbar } from "@/features/auth/auth-toolbar";

/** Public pages (terms, privacy, status): open to everyone, signed in or not, with the auth screens' look. */
export default async function PublicLayout({ children }: LayoutProps<"/">) {
  const [t, a] = await Promise.all([getTranslations("Legal"), getTranslations("Auth")]);

  return (
    <div className="flex min-h-screen flex-col bg-surface text-[14px] leading-[1.45] text-text">
      <header className="mx-auto box-border flex w-full max-w-[768px] items-center justify-between gap-3 px-6 py-6">
        <Link href="/sign-in" className="flex items-center gap-2 text-text">
          <Image src="/staffsync-logo.png" alt="" width={30} height={30} className="object-contain" />
          <span className="text-[16px] font-bold">{a("brand")}</span>
        </Link>
        <AuthToolbar />
      </header>

      <main className="mx-auto box-border w-full max-w-[768px] flex-1 px-6 pt-6 pb-16">{children}</main>

      <footer className="mx-auto box-border flex w-full max-w-[768px] flex-wrap justify-between gap-2 px-6 py-6 text-[12px] text-text-3">
        <span>{a("footer.copyright")}</span>
        <nav className="flex gap-4">
          <Link href="/terms" className="text-text-3 hover:text-text">{t("nav.terms")}</Link>
          <Link href="/privacy" className="text-text-3 hover:text-text">{t("nav.privacy")}</Link>
          <Link href="/status" className="text-text-3 hover:text-text">{t("nav.status")}</Link>
        </nav>
      </footer>
    </div>
  );
}
