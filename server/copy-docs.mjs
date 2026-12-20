// npm only packs files from this folder, so bring the repo README and LICENSE along.
import { copyFileSync } from "node:fs";

for (const file of ["README.md", "LICENSE"]) {
  copyFileSync(new URL(`../${file}`, import.meta.url), new URL(`./${file}`, import.meta.url));
}
console.log("  copied README.md and LICENSE into server/");
