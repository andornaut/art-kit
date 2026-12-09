import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Records every specifier this process resolves after this point. Static imports resolve before the
// hook is registered, so the subpaths under test are imported dynamically.
const resolved = [];
registerHooks({
  resolve(specifier, context, next) {
    resolved.push(specifier);
    return next(specifier, context);
  },
});
const resolvedSkia = () => resolved.some((specifier) => /^skia-canvas(?:\/|$)/.test(specifier));

test("build/fontCoverage imports without resolving skia-canvas", async () => {
  const { fontCoverageOf } = await import("@andornaut/art-kit/build/fontCoverage");
  assert.equal(typeof fontCoverageOf, "function");
  assert.ok(resolved.includes("./cmap.js"), "The resolve hook observes the module graph");
  assert.ok(!resolvedSkia(), resolved.join(", "));
});

test("build/fonts resolves skia-canvas, so the hook detects it", async () => {
  await import("@andornaut/art-kit/build/fonts");
  assert.ok(resolvedSkia());
});
