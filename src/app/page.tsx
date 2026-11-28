import Image from "next/image";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Image
        src="/loopleads_brand.svg"
        alt="LoopLeads"
        width={160}
        height={40}
        unoptimized
        priority
        className="h-10"
        style={{ width: "auto" }}
      />
      <h1 className="font-display text-4xl font-semibold tracking-tight text-navy-900">
        LoopLeads
      </h1>
      <p className="text-lg text-slate-500">
        LoopLeads shows local service businesses how they appear in Google
        search and AI assistants.
      </p>
    </main>
  );
}
