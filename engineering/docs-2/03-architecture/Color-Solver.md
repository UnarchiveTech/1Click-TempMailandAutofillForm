# Dynamic color solver contract

Status: **IMPLEMENTED**, established by reading all 2,209 lines of src/utils/theme/material-color-utils.ts and the generator consumer. Independent numerical comparison with the declared upstream 0.4.0 reference, browser pixels and exhaustive gamut testing remain **UNVERIFIED**. This chapter completes the source-arithmetic review previously recorded as partial; it does not certify upstream parity. The application mapping, theme persistence and accent precedence are in [Design System](../02-interface/Design-System.md#ds-008--dynamic-accent-recipe-and-theme-application).

## COLOR-001 — Representation and perceptual conversion

Colors use unsigned ARGB words; generated CSS drops alpha and emits uppercase six-digit RGB. Hex parsing accepts six or eight characters after removing an initial hash; it checks length, not full hexadecimal grammar. Six digits imply opaque alpha. RGB arithmetic resolves into clamped, rounded bytes.

sRGB channel byte b becomes n=b/255 and linear channel100×n/12.92 when n≤.040449936, otherwise100×((n+.055)/1.055)^2.4. Inverse uses channel/100≤.0031308, then12.92×n, otherwise1.055×n^(1/2.4)−.055; multiply255, round and clamp0..255. D65 white point is [95.047,100,108.883]. Matrix rows for RGB→XYZ are [.41233895,.35762064,.18051042], [.2126,.7152,.0722], [.01932141,.11916382,.95034478]. Inverse rows are [3.2413774792388685,−1.5376652402851851,−.49885366846268053], [−.9691452513005321,1.8758853451067872,.04156585616912061], [.05562093689691305,−.20395524564742123,1.0571799111220335]. Matrix multiplication takes each row's dot product.

CIELab uses epsilon216/24389 and kappa24389/27. L*=116×labF(Y/100)−16; neutral from L* maps its derived Y into all three linear RGB channels. Default viewing conditions use that D65, adapting luminance(200/π)×Y(L*=50)/100, backgroundL*=50, surround2 and discountingIlluminant=false. They are algorithm constants, not measured room or device conditions. CAM16 implements forward and inverse appearance conversion and UCS coordinates; UCS distance is1.41×(sqrt(ΔJ²+Δa²+Δb²))^.63. Reproduction may use the declared reference's CAM16/default-viewing implementation with these parameters; source-level review alone is not a floating-point equivalence oracle.

HCT stores realized CAM16 hue/chroma and realized L* after RGB gamut conversion. Constructing or setting one component solves into ARGB and refreshes all three realized values; requested chroma need not survive out-of-gamut conversion. Hue wraps0..360. Hue predicates are blue[250,270), yellow[105,125), cyan[170,207). Human string representation rounds components to integers; do not use it as the stored color precision.

## COLOR-002 — Gamut solving and quantization

For requested chroma<.0001, tone<.0001 or tone>99.9999 return neutral L* RGB immediately. Otherwise normalize hue and derive target luminance from tone. First attempt an exact Newton solve for CAM16 J: initial J=sqrt(Y)×11, at most five iterations. Reject negative linear channels or nonpositive computed luminance. Accept residual |computedY−targetY|<.002, or the final iteration, only when no channel exceeds100.01; otherwise return failure sentinel0. Update J by J−(computedY−targetY)×J/(2×computedY).

On failure, intersect the target-luminance plane with the RGB cube. Enumerate twelve cube-edge vertices by holding two channels at0/100 and solving the remaining channel from Y weights[.2126,.7152,.0722]; discard out-of-range vertices. Find the cyclic hue segment containing the requested hue. For each of three axes bisect the segment against the shipped255 critical planes for at most eight rounds, stopping when neighboring plane indices are adjacent. Return the segment midpoint converted to rounded RGB. The critical planes encode nonlinear byte-quantization boundaries; replacing this with clipping HCT-derived RGB is a different algorithm.

TonalPalette caches requested tone→ARGB in a per-palette Map without eviction. For yellow hue[105,125), tone99 is the rounded RGB average of palette tones98 and100. **getHct(tone) instead calls Hct.from directly**: it does not pass through that cache or tone99 exception. DynamicColor uses getHct; the application's additional success/warning roles use tone. Preserve this API-path distinction rather than applying the yellow exception indiscriminately.

## COLOR-003 — Contrast and role resolution

A ContrastCurve tuple(a,b,c,d) is sampled at contrast levels−1,0,.5,1; linearly interpolate within each interval and clamp to endpoints beyond them. Contrast uses luminances derived from tones clamped0..100: (higherY+5)/(lowerY+5). Lighter/darker solvers reject starting tones outside0..100, solve target luminance, reject ratio shortfall>.04, add/subtract .4 tone margin and reject results outside0..100. Failure is−1; unsafe variants fall back100/0 respectively.

DynamicColor defaults tone50, or its background's tone when supplied. Background is mandatory if a contrast curve or second background is supplied. Without background/curve, retain initial tone. Otherwise increase contrast when insufficient; a negative requested contrast level always resolves foreground against the requested ratio, even if initial tone already exceeds it. For background colors in awkward tone band[50,60), choose49 when it meets contrast, otherwise60. With two backgrounds, require both; solve light against upper tone and dark against lower. If either background prefers light foreground, prefer available light solution, else100; otherwise choose the available side, dark solution, or0 as prescribed by the resolver. Preference uses rounded tone<60; light foreground is allowed when rounded tone≤49. enableLightForeground pushes a preferred-but-disallowed tone to49.

For tone-delta pairs, determine nearer/farther roles from polarity and scheme darkness, resolve their contrast first, then enforce separation in direction+1 dark/−1 light. Move farther, clamp0..100, then move nearer if still necessary. A nearer tone in[50,60) moves to60 dark/49 light and moves farther consistently. A farther tone in that band moves similarly; stayTogether also moves nearer. Pair resolution compares role names to return this role's tone. The constraint field is stored but not independently interpreted by this 2021 resolver; chromaMultiplier is also stored without affecting this path.

Per-DynamicColor HCT cache keys scheme object identity. Cache hits return the stored HCT object. Before adding a new entry, clear only when existing size>4, so up to five entries are retained before the next miss resets it. Recreating role objects or equivalent schemes does not imply a shared global cache.

## COLOR-004 — Exact 2021 role table

Notation: L/D are initial light/dark tones; curves are ordered−1,0,.5,1. N=neutral, V=neutralVariant, P/S/T/E=primary/secondary/tertiary/error. Highest background is surfaceDim in light, surfaceBright in dark. Values below precede the contrast/delta adjustments above. Scheme contrast clamps−1..1; spec2021, phone platform and Tonal Spot are fixed by this port.

| Role                    | Palette    | Initial L / D                 | Background and curve                              |
| ----------------------- | ---------- | ----------------------------- | ------------------------------------------------- |
| background, surface     | N          | 98 / 6                        | None; background role                             |
| onBackground            | N          | 10 / 90                       | background; (3,3,4.5,7)                           |
| surfaceDim              | N          | (87,87,80,75) / 6             | Tone itself follows curve; no contrast background |
| surfaceBright           | N          | 98 / (24,24,29,34)            | Tone itself follows curve                         |
| surfaceContainerLowest  | N          | 100 / (4,4,2,0)               | Tone itself follows curve                         |
| surfaceContainerLow     | N          | (96,96,96,95) / (10,10,11,12) | Tone itself follows curve                         |
| surfaceContainer        | N          | (94,94,92,90) / (12,12,16,20) | Tone itself follows curve                         |
| surfaceContainerHigh    | N          | (92,92,88,85) / (17,17,21,25) | Tone itself follows curve                         |
| surfaceContainerHighest | N          | (90,90,84,80) / (22,22,26,30) | Tone itself follows curve                         |
| onSurface               | N          | 10 / 90                       | highest background; (4.5,7,11,21)                 |
| surfaceVariant          | V          | 90 / 30                       | None; background role                             |
| onSurfaceVariant        | V          | 30 / 80                       | highest background; (3,4.5,7,11)                  |
| inverseSurface          | N          | 20 / 90                       | None; background role                             |
| inverseOnSurface        | N          | 95 / 20                       | inverseSurface; (4.5,7,11,21)                     |
| outline                 | V          | 50 / 60                       | highest background; (1.5,3,4.5,7)                 |
| outlineVariant          | V          | 80 / 30                       | highest background; (1,1,3,4.5)                   |
| shadow, scrim           | N          | 0 / 0                         | None                                              |
| surfaceTint             | P          | 40 / 80                       | None; app maps resolved primary instead           |
| Each P/S/T/E main       | Respective | 40 / 80                       | highest background; (3,4.5,7,7)                   |
| Each onMain             | Respective | 100 / 20                      | main; (4.5,7,11,21)                               |
| Each mainContainer      | Respective | 90 / 30                       | highest background; (1,1,3,4.5)                   |
| Each onMainContainer    | Respective | 30 / 90                       | container; (3,4.5,7,11)                           |
| inversePrimary          | P          | 80 / 40                       | inverseSurface; (3,4.5,7,7)                       |
| P/S/T fixed             | Respective | 90 / 90                       | highest background; (1,1,3,4.5)                   |
| P/S/T fixedDim          | Respective | 80 / 80                       | highest background; (1,1,3,4.5)                   |
| P/S/T onFixed           | Respective | 10 / 10                       | fixedDim plus fixed; (4.5,7,11,21)                |
| P/S/T onFixedVariant    | Respective | 30 / 30                       | fixedDim plus fixed; (3,4.5,7,11)                 |

For each P/S/T/E family pair container/main, delta10, polarity nearer, stayTogether=false. For each P/S/T fixed/fixedDim pair delta10, polarity lighter, stayTogether=true. Fixed roles exist in solver but application custom-color mapping does not overwrite the base CSS's fixed roles. Palette hue/chroma recipe and extra success/warning roles are specified in DS-008; they are not additional Material solver role families.

## Reconstruction acceptance

These cases specify source-derived contracts, not newly executed results.

| ID           | Preconditions / action                                                                   | Expected current behavior                                                                                          |
| ------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| AC-COLOR-001 | Solve negligible chroma or tone near0/100; otherwise request out-of-gamut chroma.        | Neutral shortcut at stated thresholds; exact Newton attempt then bounded RGB-cube hue solve, not channel clipping. |
| AC-COLOR-002 | Request yellow palette tone99 through tone and getHct.                                   | tone averages98/100 RGB; getHct resolves directly and does not inherit that special case or tone cache.            |
| AC-COLOR-003 | Resolve main/container and fixed pairs across light/dark and negative/positive contrast. | Curves, delta10, polarity, awkward-zone and stayTogether rules apply in the documented order.                      |
| AC-COLOR-004 | Generate custom accent and inspect fixed roles/cache identity.                           | App preserves base fixed CSS roles; equal-valued distinct scheme objects do not share a DynamicColor cache entry.  |

Evidence: all active declarations in src/utils/theme/material-color-utils.ts, including viewing conditions, Cam16, HctSolver, Hct, TonalPalette, Contrast, ContrastCurve, DynamicColor, ToneDeltaPair, the 2021 role delegate and SchemeTonalSpot; complete src/utils/theme/theme-generator.ts consumer. No large implementation file is copied into this specification.
