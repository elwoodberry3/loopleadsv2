import { notFound } from "next/navigation";

// Always a 404, so there is no instant-navigation shell to validate.
export const instant = false;

/** Unknown paths inside a language render that language's 404 page. */
export default function CatchAll() {
  notFound();
}
