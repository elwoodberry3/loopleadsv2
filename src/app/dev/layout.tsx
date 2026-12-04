import { fontClassName } from "@/styles/fonts";
import "@/styles/globals.css";

/** Root layout for development-only tools (English only, never localized). */
export default function DevLayout({ children }: LayoutProps<"/dev">) {
  return (
    <html lang="en" className={`${fontClassName} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
