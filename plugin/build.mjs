import { build, context } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const watch = process.argv.includes("--watch");
const port = Number(process.env.PIXELWIRE_PORT ?? 4777);
mkdirSync("dist", { recursive: true });

/** Sandbox code: one IIFE, loaded by Figma as `main`. */
const mainOptions = {
  entryPoints: ["src/main/index.ts"],
  outfile: "dist/code.js",
  bundle: true,
  format: "iife",
  target: "es2017",
  logLevel: "info",
};

/** UI: bundled to memory, then inlined into a single ui.html (Figma loads one HTML string). */
const inlineUi = {
  name: "inline-ui",
  setup(b) {
    b.onEnd((result) => {
      if (result.errors.length) return;
      const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
      const html = readFileSync("src/ui/ui.html", "utf8").replace("/*__UI_SCRIPT__*/", () => js);
      writeFileSync("dist/ui.html", html);
      console.log("  dist/ui.html written");
    });
  },
};
const uiOptions = {
  entryPoints: ["src/ui/ui.ts"],
  bundle: true,
  format: "iife",
  target: "es2017",
  write: false,
  define: { __PIXELWIRE_PORT__: String(port) },
  plugins: [inlineUi],
  logLevel: "info",
};

if (watch) {
  const contexts = await Promise.all([context(mainOptions), context(uiOptions)]);
  await Promise.all(contexts.map((c) => c.watch()));
  console.log("watching…");
} else {
  await Promise.all([build(mainOptions), build(uiOptions)]);
}
