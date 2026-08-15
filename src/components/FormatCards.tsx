"use client";

/**
 * Section 1 — one entry per format, plus the side-by-side comparison table.
 *
 * Styled as catalogue specimens: hairline-ruled panels, serif numerals, and a
 * thin accent stripe carrying the format's identity colour.
 */

import {
  FloatEncoding,
  IntEncoding,
  FloatFormatSpec,
  IntFormatSpec,
  FLOAT_FORMATS,
  INT_FORMATS,
  encodeFloat,
  encodeInt,
  formatNumber,
  formatError,
  bytesLabel,
} from "@/lib/formats";
import { BitString, FloatBitString, Explain, FieldLegend } from "./ui";

/** Identity stripe per format — muted inks, consistent with the palette. */
const FORMAT_ACCENT: Record<string, string> = {
  fp32: "bg-accent",
  fp64: "bg-[#2F5D50]",
  fp16: "bg-[#1F4E6B]",
  bf16: "bg-[#4A3A6B]",
  int8: "bg-[#5A6A64]",
  int4: "bg-[#8A5A1A]",
  int2: "bg-[#8C2F39]",
};

function StatRow({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rule-top flex items-baseline justify-between gap-3 py-1.5">
      <span className="eyebrow shrink-0">{label}</span>
      <span
        className={`min-w-0 truncate text-right text-[13px] text-ink ${
          mono ? "font-mono" : "font-sans"
        }`}
      >
        {children}
      </span>
    </div>
  );
}

/** Error readout: exact values read green, lossy ones oxblood. */
function ErrorValue({ error }: { error: number }) {
  if (Number.isNaN(error)) {
    return <span className="font-mono text-xs text-muted">n/a</span>;
  }
  const exact = error === 0;
  return (
    <span
      className={`font-mono text-xs ${exact ? "text-exact" : "text-lossy"}`}
    >
      {formatError(error)}
    </span>
  );
}

/** Status note — a ruled marginal remark, not a coloured alert box. */
function StatusNote({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <p className="border-l-2 border-l-expo bg-paper/60 py-1.5 pl-2.5 pr-2 text-[11px] leading-snug text-ink-2">
      <span className="eyebrow mr-1.5 not-italic">{label}</span>
      {children}
    </p>
  );
}

function FloatCard({
  spec,
  input,
  encoding,
}: {
  spec: FloatFormatSpec;
  input: number;
  encoding: FloatEncoding;
}) {
  return (
    <article className="sheet flex flex-col">
      <div className={`h-[3px] ${FORMAT_ACCENT[spec.id]}`} aria-hidden />
      <div className="flex flex-1 flex-col p-4">
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[22px] font-medium leading-none text-ink">
              {spec.label}
            </h3>
            <p className="eyebrow mt-1.5">
              1 · {spec.exponentBits} · {spec.mantissaBits}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-display text-[22px] leading-none text-ink tabular-nums">
              {spec.totalBits}
            </div>
            <div className="eyebrow mt-1">bits</div>
          </div>
        </header>

        <div className="mb-3">
          <FloatBitString
            signBit={encoding.signBit}
            exponentBits={encoding.exponentBits}
            mantissaBits={encoding.mantissaBits}
            size="sm"
          />
        </div>

        <div className="mt-auto">
          <StatRow label="Size">{bytesLabel(spec.totalBits)}</StatRow>
          <StatRow label="Stored" mono>
            {formatNumber(encoding.storedValue)}
          </StatRow>
          <StatRow label="Error">
            <ErrorValue error={encoding.error} />
          </StatRow>
        </div>

        {(encoding.overflowed ||
          encoding.underflowedToZero ||
          encoding.isSubnormal) && (
          <div className="mt-3 space-y-1.5">
            {encoding.overflowed && (
              <StatusNote label="Overflow">
                {formatNumber(input)} exceeds the largest finite {spec.label}{" "}
                value ({formatNumber(spec.maxFinite)}), so it saturates to
                Infinity. Only more exponent bits would help.
              </StatusNote>
            )}
            {encoding.underflowedToZero && (
              <StatusNote label="Underflow">
                Smaller than the tiniest subnormal (
                {formatNumber(spec.minSubnormal)}), so it collapses to zero and
                the information is gone.
              </StatusNote>
            )}
            {encoding.isSubnormal && (
              <StatusNote label="Subnormal">
                Below {formatNumber(spec.minNormal)} the implicit leading 1 is
                dropped, so precision fades gradually instead of snapping to
                zero.
              </StatusNote>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function IntCard({
  spec,
  input,
  encoding,
}: {
  spec: IntFormatSpec;
  input: number;
  encoding: IntEncoding;
}) {
  return (
    <article className="sheet flex flex-col">
      <div className={`h-[3px] ${FORMAT_ACCENT[spec.id]}`} aria-hidden />
      <div className="flex flex-1 flex-col p-4">
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-[22px] font-medium leading-none text-ink">
              {spec.label}
            </h3>
            <p className="eyebrow mt-1.5">
              {spec.min} … {spec.max}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="font-display text-[22px] leading-none text-ink tabular-nums">
              {spec.totalBits}
            </div>
            <div className="eyebrow mt-1">bits</div>
          </div>
        </header>

        <div className="mb-3">
          {/* Integers have no exponent/mantissa split: the whole word is
              magnitude, with the top bit carrying sign in two's complement. */}
          <BitString
            size="sm"
            segments={[
              { bits: encoding.bits[0], kind: "sign" },
              { bits: encoding.bits.slice(1), kind: "magnitude" },
            ]}
          />
        </div>

        <div className="mt-auto">
          <StatRow label="Size">{bytesLabel(spec.totalBits)}</StatRow>
          <StatRow label="Stored" mono>
            {encoding.storedValue}
          </StatRow>
          <StatRow label="Error">
            <ErrorValue error={encoding.error} />
          </StatRow>
        </div>

        {(encoding.clamped || encoding.rounded) && (
          <div className="mt-3 space-y-1.5">
            {encoding.clamped && (
              <StatusNote label="Clamped">
                {formatNumber(input)} falls outside {spec.min}…{spec.max}, so it
                saturates at {encoding.storedValue}. Every value beyond the range
                collapses onto this same code.
              </StatusNote>
            )}
            {encoding.rounded && !encoding.clamped && (
              <StatusNote label="Rounded">
                Integers hold no fraction, so {formatNumber(input)} became{" "}
                {encoding.storedValue}.
              </StatusNote>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export function FormatCards({ input }: { input: number }) {
  const floatEncodings = FLOAT_FORMATS.map((spec) => ({
    spec,
    encoding: encodeFloat(input, spec),
  }));
  const intEncodings = INT_FORMATS.map((spec) => ({
    spec,
    encoding: encodeInt(input, spec),
  }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FieldLegend fields={["sign", "exponent", "mantissa", "magnitude"]} />
        <p className="eyebrow">grouped in fours</p>
      </div>

      <section>
        <h3 className="eyebrow mb-3 border-b-hair border-rule pb-2">
          Floating point
        </h3>
        <div className="grid gap-px bg-rule sm:grid-cols-2 xl:grid-cols-4">
          {floatEncodings.map(({ spec, encoding }) => (
            <FloatCard
              key={spec.id}
              spec={spec}
              input={input}
              encoding={encoding}
            />
          ))}
        </div>
      </section>

      <section>
        <h3 className="eyebrow mb-3 border-b-hair border-rule pb-2">Integer</h3>
        <div className="grid gap-px bg-rule sm:grid-cols-2 xl:grid-cols-4">
          {intEncodings.map(({ spec, encoding }) => (
            <IntCard
              key={spec.id}
              spec={spec}
              input={input}
              encoding={encoding}
            />
          ))}
        </div>
      </section>

      <ComparisonTable floats={floatEncodings} ints={intEncodings} />
    </div>
  );
}

function ComparisonTable({
  floats,
  ints,
}: {
  floats: { spec: FloatFormatSpec; encoding: FloatEncoding }[];
  ints: { spec: IntFormatSpec; encoding: IntEncoding }[];
}) {
  const rows = [
    ...floats.map(({ spec, encoding }) => ({
      id: spec.id,
      label: spec.label,
      bits: spec.totalBits,
      stored: encoding.storedValue,
      error: encoding.error,
      note: encoding.overflowed
        ? "overflowed"
        : encoding.underflowedToZero
          ? "underflowed"
          : encoding.isSubnormal
            ? "subnormal"
            : null,
    })),
    ...ints.map(({ spec, encoding }) => ({
      id: spec.id,
      label: spec.label,
      bits: spec.totalBits,
      stored: encoding.storedValue,
      error: encoding.error,
      note: encoding.clamped ? "clamped" : encoding.rounded ? "rounded" : null,
    })),
  ];

  return (
    <figure className="m-0">
      <figcaption className="mb-3 border-b-hair border-rule pb-2">
        <h3 className="font-display text-[19px] font-medium text-ink">
          The same number, seven ways
        </h3>
        <p className="mt-1 font-sans text-xs text-muted">
          A cost/accuracy ladder: fewer bits on the left, larger error on the
          right.
        </p>
      </figcaption>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">
            Comparison of storage size, stored value, and error for each numeric
            format.
          </caption>
          <thead>
            <tr className="border-b-hair border-rule">
              <th scope="col" className="eyebrow py-2 pr-3 text-left">
                Format
              </th>
              <th scope="col" className="eyebrow py-2 pr-3 text-right">
                Bits
              </th>
              <th scope="col" className="eyebrow py-2 pr-3 text-right">
                Bytes
              </th>
              <th scope="col" className="eyebrow py-2 pr-3 text-right">
                Stored value
              </th>
              <th scope="col" className="eyebrow py-2 text-right">
                Error
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="rule-top">
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-[3px] ${FORMAT_ACCENT[r.id]}`}
                      aria-hidden
                    />
                    <span className="font-sans font-medium text-ink">
                      {r.label}
                    </span>
                    {r.note && (
                      <span className="eyebrow text-expo-fg">{r.note}</span>
                    )}
                  </span>
                </th>
                <td className="py-2 pr-3 text-right font-mono text-ink-2 tabular-nums">
                  {r.bits}
                </td>
                <td className="py-2 pr-3 text-right font-mono text-ink-2 tabular-nums">
                  {r.bits / 8}
                </td>
                <td className="py-2 pr-3 text-right font-mono text-ink tabular-nums">
                  {formatNumber(r.stored)}
                </td>
                <td className="py-2 text-right">
                  <ErrorValue error={r.error} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="prose-column mt-4 max-w-column border-t-hair border-rule pt-3 text-[15px]">
        <Explain term="Dynamic range">
          The span between the smallest and largest magnitude a format can
          represent. It is set almost entirely by the exponent bits — each extra
          exponent bit roughly squares the reachable range.
        </Explain>{" "}
        comes from the exponent field;{" "}
        <Explain term="precision">
          How finely spaced representable values are within a given magnitude. It
          is set by the mantissa bits — each extra mantissa bit halves the gap
          between neighbouring values.
        </Explain>{" "}
        comes from the mantissa. That single fact explains BF16 and FP16
        entirely: same sixteen bits, but BF16 spends them on range (eight
        exponent bits, as FP32 has) while FP16 spends them on precision (ten
        mantissa bits).
      </p>
    </figure>
  );
}
