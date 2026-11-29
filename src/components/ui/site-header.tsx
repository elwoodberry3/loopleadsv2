import Image from "next/image";
import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center px-4 py-5 sm:px-6">
      <Link
        href="/"
        aria-label="LoopLeads home"
        className="inline-flex rounded-md"
      >
        {/* Brand asset: referenced as-is, never recolored. */}
        <Image
          src="/loopleads_brand.svg"
          alt="LoopLeads"
          width={140}
          height={35}
          unoptimized
          priority
          className="h-8"
          style={{ width: "auto" }}
        />
      </Link>
    </header>
  );
}
