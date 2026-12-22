import { getCollection } from "astro:content";
import { toFumadocsSource } from "@fumadocs/astro/source";
import { createPress } from "@fumapress/astro/config";
import icon from "../assets/logo.svg?url";

export default createPress(
  toFumadocsSource(await getCollection("docs"), await getCollection("meta")),
).config({
  site: {
    name: "pi-shake",
    git: { user: "chandra447", repo: "pi-shake", branch: "main", rootDir: "website" },
  },
  head: [{ tag: "link", attrs: { rel: "icon", href: icon } }],
});
