# API entry points

Use explicit `@andornaut/art-kit/build/<name>` imports for development tools,
asset generation and diagnostics. For example:

```ts
import { decodePng } from "@andornaut/art-kit/build/png";
import { compareRgba } from "@andornaut/art-kit/build/compareRgba";
```

Names describe supported use, rather than incidental portability. Pure helpers remain
build APIs when their supported callers are development tools. There are no runtime or
test entry points, empty category APIs or mixed root barrel. A future runtime or reusable
test contract requires explicit ownership and scope. Runtime modules must not transitively
import Node, build or test modules; build may reuse runtime, and test may use either.

<a name="migration-map"></a>
<a name="compatibility-and-publication"></a>

## Import dependencies

Paths below are relative to `@andornaut/art-kit`. `build/build` names the build orchestrator.

| Path                   | Implementation dependencies |
| ---------------------- | --------------------------- |
| `./build/atlasLayout`  | Portable import graph       |
| `./build/atlasBuild`   | Portable import graph       |
| `./build/rgbaImage`    | Portable import graph       |
| `./build/indexedPng`   | Node dependencies           |
| `./build/png`          | Node dependencies           |
| `./build/webp`         | Node dependencies           |
| `./build/woff2`        | Node dependencies           |
| `./build/gif`          | Portable import graph       |
| `./build/ico`          | Node dependencies           |
| `./build/spriteSheet`  | Node dependencies           |
| `./build/draw`         | Portable import graph       |
| `./build/colour`       | Portable import graph       |
| `./build/fonts`        | Node dependencies           |
| `./build/fontCoverage` | Portable import graph       |
| `./build/bitmapFont`   | Portable import graph       |
| `./build/grid`         | Portable import graph       |
| `./build/raster`       | Portable import graph       |
| `./build/glyphAtlas`   | Portable import graph       |
| `./build/build`        | Node dependencies           |
| `./build/compareRgba`  | Portable import graph       |

The twelve portable import graphs have no Node or external codec value imports. In
particular, `atlasBuild` takes read/decode/encode callbacks; `bitmapFont` imports
the raster pixel operations and argument checks at runtime, with glyph-atlas definitions imported
only as types. `fontCoverage` reads font coverage from bytes without loading Skia. `compareRgba`
is a portable development diagnostic, not a test-only or game runtime API.
This is a static portability distinction, not a browser qualification claim.

The other eight modules require Node directly or transitively. `fonts` statically loads
optional Skia; `woff2` loads its optional codec only on encoding. `spriteSheet` includes
filesystem writing and uses the Node RGBA PNG encoder. The PNG, WebP and WOFF2 APIs retain
their Node codec contracts. Namespace paths do not change package-wide engine or peer requirements.

## Publication

Export maps enumerate supported leaf paths explicitly, with no root, wildcard, runtime or test
entry points. Any other import path rejects with `ERR_PACKAGE_PATH_NOT_EXPORTED`, including the
flat `./<name>` aliases that [version 0.28.0](https://github.com/andornaut/art-kit/releases/tag/v0.28.0)
removed in favour of `./build/<name>`.

Fixtures, source fonts, test decoders, semantics assertions and local build/test harnesses
remain unpublished. Private production helpers may ship in `dist` for internal imports;
they are not public entry points.
