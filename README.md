# Quantization Explorer

An interactive, single-page educational calculator that shows how decimal
numbers become bits — and what quantizing a tensor actually costs.

Everything runs client-side. There is no backend.

```bash
npm install
npm run dev      # http://localhost:3000
```

Other scripts:

```bash
npm test         # 141 correctness checks on the conversion library
npm run build    # production build
npm run typecheck
```

## What's in it

**Section 1 — Single-value format converter.** Type a number and see it encoded
simultaneously in FP32, FP64, FP16, BF16, INT8, INT4 and INT2. Each card shows
the raw bit string (color-coded by field), the size in bits and bytes, the value
actually stored, and the error. Overflow, underflow, subnormals and integer
clamping are flagged explicitly. Ends with a side-by-side comparison table.

**Section 1B — Step-by-step walkthrough.** The key learning feature. Expands
into a five-step tutorial breakdown for the number currently typed: sign bit →
decimal-to-binary (with every fraction multiplication shown) → normalization →
exponent biasing → bit assembly. A dropdown switches the target format, and the
bias and field widths follow automatically. A toggle reveals the matching
**reverse walkthrough**, decoding the bits back to decimal.

Non-terminating fractions (`0.1`, `-3.14159`) show the first 12 iterations and
explain that the repeat is where representation error comes from.

**Section 2 — Range quantization visualizer.** Absmax (symmetric) quantization
of a vector to INT8/INT4/INT2, with each precision showing its own mini
walkthrough: find α → compute the scale → per-value table → aggregate error →
memory saved. A scatter plot maps each original value against its dequantized
position; distance from the dashed diagonal is the error.

Try the **"With an outlier"** preset: at INT4 the vector collapses from 7
distinct codes to 2, and every small value snaps to zero. That is the central
problem in real LLM quantization.

## File structure

```
src/
  app/
    page.tsx              # the single page; owns input state
    layout.tsx
    globals.css           # Tailwind + shared component classes
    icon.svg
  components/
    ui.tsx                # BitString, legends, callouts, tooltips
    FormatCards.tsx       # Section 1 cards + comparison table
    Walkthrough.tsx       # Section 1B forward + reverse walkthroughs
    QuantizationPanel.tsx # Section 2 panels + Recharts plot
  hooks/
    useDebounced.ts
  lib/
    formats.ts            # float/int encoding and decoding
    walkthrough.ts        # step generation
    quantize.ts           # absmax vector quantization
    __tests__/run.ts      # correctness checks
```

## Notes on correctness

Numerical correctness was the top priority, so the approach is deliberate:

- **FP32 and FP64** use native `Float32Array` / `Float64Array`. Rounding is done
  by the CPU, so it is exact by construction.
- **FP16 and BF16** have no native JS type and are encoded by hand from the
  magnitude, including subnormals and overflow-to-Infinity. Both use
  **round-half-to-even**, which is what IEEE-754 mandates and what hardware
  does — `Math.round` rounds ties away from zero and would be wrong here.
- **The fraction expansion** in Step 2 is computed with exact `BigInt`
  arithmetic over numerator/denominator pairs, not floating point. The
  multiplication lines shown to the student are genuinely the operations being
  described, so the table cannot drift from the real value.
- **The reverse walkthrough** decodes through the same code path the cards use,
  so it demonstrates a real round-trip rather than replaying stored values.

`npm test` asserts against independently known bit patterns (IEEE-754 reference
values and hand-computed encodings) rather than against the implementation's own
output: 6.75, 0.1, ±2, 0.15625, the FP16 ceiling at 65504/65536, the smallest
subnormal at 2⁻²⁴, ties-to-even, two's complement edges, and absmax invariants
(α maps exactly to `2^(b-1)-1`, zero stays zero, all-zero vectors do not divide
by zero).

Display values in Section 2 are rounded to ~6 significant digits so the FP32
baseline's own representation error (`5.2` really stores as `5.19999980927`)
does not obscure the quantization lesson. The exact values are in the `title`
tooltips.

## Notes on the method

Symmetric absmax quantization uses only `±(2^(b-1) − 1)`, deliberately leaving
`-2^(b-1)` unused so that 0.0 maps to exactly 0. The memory figures include the
4-byte FP32 scale factor as overhead, which is why an 8-element INT8 vector
compresses 2.67× rather than the theoretical 4× — the panel explains this and
notes that the overhead vanishes on real tensors.
