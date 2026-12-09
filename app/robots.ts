import type { MetadataRoute } from "next";

/** The public page may be found; the private notes and their login, never. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { allow: "/$", disallow: "/", userAgent: "*" },
  };
}
