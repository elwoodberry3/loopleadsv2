/**
 * Parent company details shown in the public footer (LL-CR-2026-1225-001: D4 Adbyrd's
 * social accounts, D6 Adbyrd's published address and phone), as listed on adbyrd.com.
 */
export const PARENT_COMPANY = {
  name: "Adbyrd, LLC",
  site: "https://www.adbyrd.com",
  address: ["251 N Rose St", "Kalamazoo, MI 49007"],
  phoneDisplay: "+1 (888) 712-1694",
  phoneHref: "tel:+18887121694",
} as const;

export const SOCIAL_LINKS = [
  {
    key: "instagram",
    label: "Instagram",
    href: "https://www.instagram.com/adbyrdmarketing/",
  },
  {
    key: "facebook",
    label: "Facebook",
    href: "https://www.facebook.com/people/AdByrd-Advertising-Agency/100088307161043/",
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    href: "https://www.linkedin.com/company/adbyrd/",
  },
  { key: "youtube", label: "YouTube", href: "https://www.youtube.com/@adbyrd" },
  {
    key: "tiktok",
    label: "TikTok",
    href: "https://www.tiktok.com/@adbyrdmarketing",
  },
] as const;
