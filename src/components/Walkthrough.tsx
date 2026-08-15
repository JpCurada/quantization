"use client";

/**
 * Section 1B — the step-by-step conversion walkthrough, set as a long-form
 * essay: serif prose, monospace plates for the arithmetic, hairline rules.
 *
 * Everything rendered here is derived from buildForwardWalkthrough /
 * buildReverseWalkthrough, which recompute from the user's live input. There
 * are no hardcoded numbers in the narrative.
 */

import { useState } from "react";
import {
  FLOAT_FORMATS,
  FLOAT_FORMAT_BY_ID,
  FloatFormatId,
  formatNumber,
  groupBits,
} from "@/lib/formats";
import {
  buildForwardWalkthrough,
  buildReverseWalkthrough,
} from "@/lib/walkthrough";
import {
  FloatBitString,
  StepHeader,
  Callout,
  FieldLegend,
  Explain,
  Toggle,
} from "./ui";

export function Walkthrough({ input }: { input: number }) {
  const [open, setOpen] = useState(true);
  const [formatId, setFormatId] = useState<FloatFormatId>("fp32");
  const [showReverse, setShowReverse] = useState(false);

  const spec = FLOAT_FORMAT_BY_ID[formatId];
  const w = buildForwardWalkthrough(input, spec);
  const r = buildReverseWalkthrough(w.finalBits, spec);

  return (
    <div className="border-hair border-rule bg-leaf">
      <h3>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-baseline justify-between gap-4 border-b-hair border-rule px-4 py-3.5 text-left sm:px-6"
        >
          <span className="min-w-0">
            <span className="eyebrow block">The working</span>
            <span className="mt-1 block font-display text-[19px] font-medium leading-snug text-ink">
              Show me the steps
            </span>
          </span>
          <span className="eyebrow shrink-0 text-accent">
            {open ? "Close" : "Open"}
          </span>
        </button>
      </h3>

      {open && (
        /* The reference sets its reading column at 608px of text inside a
           720px frame; mirroring that keeps line length in the comfortable
           60-75 character range rather than letting prose run the full width. */
        <div className="max-w-[688px] px-4 py-5 sm:px-6 sm:py-7">
          {/* Controls ------------------------------------------------- */}
          <div className="mb-7 flex flex-wrap items-center justify-between gap-4 border-b-hair border-rule pb-4">
            <div className="flex items-center gap-2.5">
              <label htmlFor="wt-format" className="eyebrow">
                Format
              </label>
              <select
                id="wt-format"
                value={formatId}
                onChange={(e) => setFormatId(e.target.value as FloatFormatId)}
                className="border-hair border-rule bg-paper px-2.5 py-1.5 font-sans text-[13px] text-ink"
              >
                {FLOAT_FORMATS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label} — {f.exponentBits}e / {f.mantissaBits}m · bias{" "}
                    {f.bias}
                  </option>
                ))}
              </select>
            </div>
            <Toggle
              checked={showReverse}
              onChange={setShowReverse}
              label="Also decode back"
            />
          </div>

          {/* Standfirst ----------------------------------------------- */}
          <div className="mb-7 max-w-column">
            <p className="font-accent text-[16px] italic text-accent">
              A conversion, worked by hand
            </p>
            <h4 className="mt-2 font-display text-[30px] font-medium leading-[1.1] tracking-[-0.015em] text-ink sm:text-[34px]">
              Converting {formatNumber(input)} to {spec.label}
            </h4>
            <p className="eyebrow mt-3">
              {spec.totalBits} bits · 1 sign · {spec.exponentBits} exponent ·{" "}
              {spec.mantissaBits} mantissa · bias {spec.bias}
            </p>
          </div>

          {w.specialCase ? (
            <Callout tone="insight" title="A special value">
              {w.specialCase}
              <div className="mt-3">
                <FloatBitString
                  signBit={w.encoding.signBit}
                  exponentBits={w.encoding.exponentBits}
                  mantissaBits={w.encoding.mantissaBits}
                />
              </div>
            </Callout>
          ) : (
            <div className="space-y-7">
              <Step1Sign w={w} />
              <Step2Binary w={w} />
              <Step3Normalize w={w} />
              <Step4Bias w={w} />
              <Step5Assemble w={w} />
            </div>
          )}

          {showReverse && (
            <div className="mt-9 border-t-hair border-rule pt-7">
              <ReverseWalkthroughView r={r} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type W = ReturnType<typeof buildForwardWalkthrough>;

/** Shared wrapper so every step sits on the same rhythm. */
function Step({
  children,
}: {
  children: React.ReactNode;
}) {
  return <section className="max-w-column">{children}</section>;
}

/* ------------------------------------------------------------------ */
/* Step 1 — sign                                                       */
/* ------------------------------------------------------------------ */

function Step1Sign({ w }: { w: W }) {
  return (
    <Step>
      <StepHeader number={1} title="The sign bit" accent="sign" />
      <p className="prose-column">
        Ask the simplest question first: is the number positive or negative?{" "}
        <span className="font-mono text-[15px]">{formatNumber(w.input)}</span> is{" "}
        <em>{w.isNegative ? "negative" : "positive"}</em>, so the sign bit is{" "}
        <span className="bg-sign-bg px-1.5 py-0.5 font-mono text-sign-fg">
          {w.signBit}
        </span>
        .
      </p>
      <p className="prose-column mt-2.5 text-[15px] text-muted">
        Floats use sign-and-magnitude: the sign is stored entirely separately
        from the value, so +x and −x differ by exactly one bit. Two&rsquo;s
        complement integers behave quite differently — negating one changes many
        bits at once.
      </p>
    </Step>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2 — decimal to binary                                          */
/* ------------------------------------------------------------------ */

function Step2Binary({ w }: { w: W }) {
  const magnitude = Math.abs(w.input);
  return (
    <Step>
      <StepHeader number={2} title="Write the number in binary" />
      <p className="prose-column mb-4">
        Work with the magnitude, {formatNumber(magnitude)}, and split it into a
        whole part and a fractional part.
      </p>

      <div className="grid gap-5 sm:grid-cols-2">
        {/* Whole part */}
        <div>
          <h5 className="eyebrow mb-2 border-b-hair border-rule pb-1.5">
            Whole part · {w.whole.value}
          </h5>
          {w.whole.value === 0 ? (
            <p className="prose-column text-[15px]">
              There is no whole part, so a single{" "}
              <span className="font-mono">0</span> sits before the binary point.
              All the information lives in the fraction.
            </p>
          ) : (
            <>
              <div className="plate">
                {w.whole.placeValueSum} → {w.whole.bits}
              </div>
              <p className="prose-column mt-2 text-[14px] text-muted">
                Each 1 marks a power of two; add them to recover the number.
              </p>
            </>
          )}
        </div>

        {/* Fraction part */}
        <div>
          <h5 className="eyebrow mb-2 border-b-hair border-rule pb-1.5">
            Fraction · {w.fraction ? w.fraction.decimal : "none"}
          </h5>
          {!w.fraction ? (
            <p className="prose-column text-[15px]">
              The number is whole, so there is nothing after the point.
            </p>
          ) : (
            <>
              <p className="prose-column mb-2 text-[14px] text-muted">
                Multiply by two repeatedly, reading off each whole digit:
              </p>
              <div className="plate">
                {w.fraction.steps.map((s, i) => (
                  <div key={i}>
                    <span className="text-rule">
                      {s.input.padEnd(13, " ")}
                    </span>
                    <span className="text-muted"> × 2 = </span>
                    <span>{s.product.padEnd(13, " ")}</span>
                    <span className="text-muted"> → </span>
                    <span className="font-semibold text-[#8FBBD0]">
                      {s.bit}
                    </span>
                  </div>
                ))}
                {w.fraction.terminates ? (
                  <div className="text-[#7FB79A]">0.0 → stop</div>
                ) : (
                  <div className="text-[#D9B26A]">… repeats forever</div>
                )}
              </div>
              <p className="prose-column mt-2 text-[14px] text-muted">
                Reading downward:{" "}
                <span className="font-mono text-mant-fg">
                  {w.fraction.bits}
                </span>
              </p>
            </>
          )}
        </div>
      </div>

      {w.fraction && !w.fraction.terminates && (
        <div className="mt-4">
          <Callout tone="warn" title="This fraction never ends">
            The expansion above repeats forever, but only {w.spec.mantissaBits}{" "}
            mantissa bits are available, so it must be rounded. This is precisely
            where{" "}
            <Explain term="representation error">
              The error introduced when a decimal number has no exact binary
              form. It exists the moment you store the number, before any
              arithmetic happens — which is why 0.1 + 0.2 ≠ 0.3 in almost every
              language.
            </Explain>{" "}
            is born: the number you typed simply has no exact binary form.
          </Callout>
        </div>
      )}

      <p className="prose-column mt-4 border-t-hair border-rule pt-3">
        Put together, {formatNumber(magnitude)} ={" "}
        <span className="font-mono text-[15px] text-accent">
          {w.binaryCombined}
        </span>{" "}
        in binary.
      </p>
    </Step>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3 — normalize                                                  */
/* ------------------------------------------------------------------ */

function Step3Normalize({ w }: { w: W }) {
  return (
    <Step>
      <StepHeader
        number={3}
        title="Normalize into base-two scientific notation"
        accent="mantissa"
      />
      <p className="prose-column mb-3">
        Shift the binary point until exactly one <span className="font-mono">1</span>{" "}
        stands before it — the form <span className="font-mono">1.xxxx × 2ⁿ</span>
        . {w.shiftDescription}
      </p>

      <div className="plate">
        <div>
          <span className="text-rule">before </span>
          {w.binaryCombined}
        </div>
        <div>
          <span className="text-rule">after  </span>
          <span className="text-[#8FBBD0]">{w.normalizedDisplay}</span>
        </div>
      </div>

      <dl className="mt-3 grid gap-px border-hair border-rule bg-rule sm:grid-cols-2">
        <div className="bg-leaf px-3 py-2.5">
          <dt className="eyebrow text-mant-fg">Mantissa · after the point</dt>
          <dd className="mt-1 break-all font-mono text-xs text-mant-fg">
            {w.normalizedMantissa || "(all zeros)"}
          </dd>
        </div>
        <div className="bg-leaf px-3 py-2.5">
          <dt className="eyebrow text-expo-fg">Power</dt>
          <dd className="mt-1 font-mono text-xs text-expo-fg">2^{w.power}</dd>
        </div>
      </dl>

      {!w.isSubnormalResult && (
        <p className="prose-column mt-3 text-[15px] text-muted">
          <em className="text-ink-2">The leading 1 is never stored.</em> Every
          normalized binary number begins with{" "}
          <span className="font-mono">1.</span>, so writing it down would waste a
          bit. It is restored automatically on decoding, which is why{" "}
          {w.spec.mantissaBits} stored bits buy {w.spec.mantissaBits + 1} bits of
          real precision. Printers would call it an understood character; the
          standard calls it the hidden bit.
        </p>
      )}
    </Step>
  );
}

/* ------------------------------------------------------------------ */
/* Step 4 — bias                                                       */
/* ------------------------------------------------------------------ */

function Step4Bias({ w }: { w: W }) {
  return (
    <Step>
      <StepHeader number={4} title="Bias the exponent" accent="exponent" />
      <p className="prose-column mb-3">
        The exponent field holds an unsigned number, so a fixed bias is added to
        let it express negative powers.
      </p>

      <div className="plate">
        <div>stored exponent = power + bias</div>
        <div>
          stored exponent = {w.power} + {w.bias} ={" "}
          <span className="font-semibold text-[#D9B26A]">
            {w.storedExponent}
          </span>
        </div>
        <div className="mt-1">
          {w.storedExponent} in {w.spec.exponentBits} bits ={" "}
          <span className="font-semibold text-[#D9B26A]">
            {groupBits(w.storedExponentBits, 4)}
          </span>
        </div>
      </div>

      <p className="prose-column mt-3 text-[15px] text-muted">
        The bias for {w.spec.label} is {w.bias}, always 2<sup>(e−1)</sup> − 1 for
        an e-bit field. It lets the exponent span roughly −{w.bias} to +{w.bias}{" "}
        while still comparing as a plain unsigned integer — a trick that makes
        float comparison cheap in hardware.
      </p>

      {w.isSubnormalResult && (
        <p className="prose-column mt-2.5 border-l-2 border-l-mant pl-3 text-[15px] text-ink-2">
          This value is subnormal, so the exponent field is forced to zeros
          rather than computed from the power.
        </p>
      )}
    </Step>
  );
}

/* ------------------------------------------------------------------ */
/* Step 5 — assemble                                                   */
/* ------------------------------------------------------------------ */

function Step5Assemble({ w }: { w: W }) {
  const { spec, encoding } = w;
  return (
    <Step>
      <StepHeader number={5} title={`Set all ${spec.totalBits} bits`} />
      <p className="prose-column mb-4">
        Concatenate the three fields in order: sign, exponent, mantissa.
      </p>

      <table className="w-full border-collapse text-[13px]">
        <caption className="sr-only">
          The three fields of the assembled {spec.label} value.
        </caption>
        <thead>
          <tr className="border-b-hair border-rule">
            <th scope="col" className="eyebrow py-2 pr-3 text-left">
              Field
            </th>
            <th scope="col" className="eyebrow py-2 pr-3 text-right">
              Width
            </th>
            <th scope="col" className="eyebrow py-2 pr-3 text-left">
              Value
            </th>
            <th scope="col" className="eyebrow py-2 text-left">
              Bits
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="rule-top">
            <th scope="row" className="py-2 pr-3 text-left font-normal">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-[3px] bg-sign" aria-hidden />
                <span className="text-sign-fg">Sign</span>
              </span>
            </th>
            <td className="py-2 pr-3 text-right font-mono text-muted">1</td>
            <td className="py-2 pr-3 text-ink-2">
              {w.isNegative ? "negative" : "positive"}
            </td>
            <td className="py-2">
              <span className="bg-sign-bg px-1.5 py-0.5 font-mono text-sign-fg">
                {encoding.signBit}
              </span>
            </td>
          </tr>
          <tr className="rule-top">
            <th scope="row" className="py-2 pr-3 text-left font-normal">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-[3px] bg-expo" aria-hidden />
                <span className="text-expo-fg">Exponent</span>
              </span>
            </th>
            <td className="py-2 pr-3 text-right font-mono text-muted">
              {spec.exponentBits}
            </td>
            <td className="py-2 pr-3 font-mono text-ink-2">
              {w.storedExponent}
            </td>
            <td className="py-2">
              <span className="bg-expo-bg px-1.5 py-0.5 font-mono text-expo-fg">
                {groupBits(encoding.exponentBits, 4)}
              </span>
            </td>
          </tr>
          <tr className="rule-top">
            <th scope="row" className="py-2 pr-3 text-left font-normal">
              <span className="flex items-center gap-2">
                <span className="h-2.5 w-[3px] bg-mant" aria-hidden />
                <span className="text-mant-fg">Mantissa</span>
              </span>
            </th>
            <td className="py-2 pr-3 text-right font-mono text-muted">
              {spec.mantissaBits}
            </td>
            <td className="py-2 pr-3 text-[12px] text-muted">
              zero-padded to width
            </td>
            <td className="py-2">
              <span className="inline-block break-all bg-mant-bg px-1.5 py-0.5 font-mono text-mant-fg">
                {groupBits(encoding.mantissaBits, 4)}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Final assembled string — the plate the whole essay builds toward. */}
      <div className="mt-5 border-hair border-ink bg-paper p-4">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h5 className="eyebrow">Final {spec.totalBits}-bit pattern</h5>
          <FieldLegend />
        </div>
        <FloatBitString
          signBit={encoding.signBit}
          exponentBits={encoding.exponentBits}
          mantissaBits={encoding.mantissaBits}
          size="md"
        />
        <dl className="mt-4 grid gap-px bg-rule sm:grid-cols-2">
          <div className="bg-paper pr-3 pt-3 sm:pt-0">
            <dt className="eyebrow">Stored value</dt>
            <dd className="mt-1 font-mono text-[15px] text-ink">
              {formatNumber(encoding.storedValue)}
            </dd>
          </div>
          <div className="bg-paper pl-0 pt-3 sm:pl-3 sm:pt-0">
            <dt className="eyebrow">Error against your input</dt>
            <dd
              className={`mt-1 font-mono text-[15px] ${
                encoding.error === 0 ? "text-exact" : "text-lossy"
              }`}
            >
              {encoding.error === 0
                ? "0 · stored exactly"
                : formatNumber(encoding.error)}
            </dd>
          </div>
        </dl>
      </div>

      {w.roundingNote && (
        <div className="mt-4">
          <Callout tone="warn" title="Rounding happened here">
            {w.roundingNote}
          </Callout>
        </div>
      )}
      {w.exponentOverflowed && (
        <div className="mt-4">
          <Callout tone="warn" title="Overflow">
            The exponent required exceeds what {w.spec.label} can encode, so the
            result saturates to Infinity. More mantissa bits would not help; this
            is a failure of range, and only exponent bits cure it.
          </Callout>
        </div>
      )}
    </Step>
  );
}

/* ------------------------------------------------------------------ */
/* Reverse walkthrough                                                 */
/* ------------------------------------------------------------------ */

function ReverseWalkthroughView({
  r,
}: {
  r: ReturnType<typeof buildReverseWalkthrough>;
}) {
  return (
    <div className="max-w-column">
      <header className="mb-5">
        <p className="font-accent text-[16px] italic text-accent">
          The same road, walked backwards
        </p>
        <h4 className="mt-2 font-display text-[26px] font-medium leading-tight tracking-[-0.015em] text-ink">
          Decoding the bits back to decimal
        </h4>
        <p className="prose-column mt-2 text-[15px] text-muted">
          This is what hardware does every time it reads a float from memory.
        </p>
      </header>

      <div className="mb-6 border-hair border-rule bg-paper p-3.5">
        <div className="eyebrow mb-2">
          Starting from these {r.spec.totalBits} bits
        </div>
        <FloatBitString
          signBit={r.signBit}
          exponentBits={r.exponentBits}
          mantissaBits={r.mantissaBits}
        />
      </div>

      <div className="space-y-6">
        {r.steps.map((s) => (
          <section key={s.number}>
            <StepHeader number={s.number} title={s.title} />
            <p className="prose-column mb-2.5">{s.detail}</p>
            {s.code && <div className="plate">{s.code}</div>}
          </section>
        ))}
      </div>

      <div className="mt-6 border-l-2 border-l-accent bg-accent-soft/50 py-3 pl-4 pr-3">
        <div className="eyebrow">Recovered value</div>
        <div className="mt-1 font-display text-[28px] leading-none text-accent">
          {formatNumber(r.finalValue)}
        </div>
        <p className="prose-column mt-2.5 text-[15px] text-ink-2">
          Decoding is exact and lossless — these bits always give back precisely
          this value. Any difference from what you first typed was introduced on
          the way <em>in</em>, at the rounding in step five, never on the way out.
        </p>
      </div>
    </div>
  );
}
