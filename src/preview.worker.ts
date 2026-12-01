import wasm from "@myriaddreamin/typst-ts-web-compiler/wasm?url";
import regular from "../fonts/LiberationSans-Regular.ttf?url";
import bold from "../fonts/LiberationSans-Bold.ttf?url";

// The upstream browser wrapper reads window.location during initialization.
Object.defineProperty(globalThis, "window", { value: globalThis });
const ready = import("@myriaddreamin/typst.ts/contrib/all-in-one-lite").then(
  ({ TypstSnippet }) => {
    const compiler = new TypstSnippet();
    compiler.setCompilerInitOptions({ getModule: () => wasm });
    compiler.use(
      TypstSnippet.disableDefaultFontAssets(),
      TypstSnippet.preloadFonts([regular, bold]),
    );
    return compiler;
  },
);
let task = Promise.resolve();
self.onmessage = (event) => {
  const { revision, source } = event.data as {
    revision: number;
    source: string;
  };
  task = task.then(async () => {
    try {
      const pdf = await (await ready).pdf({ mainContent: source });
      if (!pdf?.length) throw new Error("Empty PDF");
      self.postMessage({ revision, pdf });
    } catch (error) {
      console.error("Typst preview:", String(error));
      self.postMessage({
        revision,
        error: "Preview could not typeset this draft.",
      });
    }
  });
};
