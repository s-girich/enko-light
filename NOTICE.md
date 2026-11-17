# Kresty source provenance

Upstream: https://github.com/blessque/kresty
Commit: `2e94962c9d7a7f2db8f90fc33364e0c8c6f46be2`
Inspected and copied: 22 October 2026.
Port reference: https://github.com/blessque/kresty/blob/main/docs/LIGHT_PORT.md

The original files in `vendor/kresty/src/gpu/`, `src/shared/lightMask.ts`, and `src/screens/main/variants.ts` are copied unchanged. Original comments and attribution are retained. `src/kresty-engine.js` is a generated classic-script package of these sources: TypeScript is transformed, relative imports become internal module lookups, raw shaders are embedded, and the build-tool development flag becomes false. Rendering algorithms are not rewritten.

No LICENSE, COPYING, or explicit license declaration was found in the inspected repository snapshot. Public availability is not a grant of an open-source license. This local port does not assert redistribution rights or assign a new license to upstream code. Confirm the relevant rights with the repository owner before distributing the copied engine.

Adaptations are separate: configurable aperture geometry, periodic time mapping, OKLCH spectral mapping, light-background compositing, UI and export. The original cross/emblem assets, site navigation, pointer/scroll behavior, CSS screen blending and site-specific Light Lab storage/URL controls are not reused because they do not apply to this standalone generator.
