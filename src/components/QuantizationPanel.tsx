"use client";

/**
 * Section 2 — absmax (symmetric) vector quantization, presented as a worked
 * example per precision plus a plot of where values land on the grid.
 */

import {
  QuantizationResult,
  quantizeVector,
} from "@/lib/quantize";
import { IntFormatSpec, formatNumber } from "@/lib/formats";
import { Callout, Explain, StepHeader } from "./ui";
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Legend,
} from "recharts";

/** Identity stripe per precision, matching the Section 1 specimens. */
const PANEL_ACCENT: Record<string, string> = {
  int8: "bg-[#5A6A64]",
  int4: "bg-[#8A5A1A]",
  int2: "bg-[#8C2F39]",
};

export function QuantizationPanel({
  values,
  spec,
}: {
  values: number[];
  spec: IntFormatSpec;
}) {
  if (values.length === 0) return null;
  const result = quantizeVector(values, spec);

  return (
    <article className="border-hair border-rule bg-leaf">
      <div className={`h-[3px] ${PANEL_ACCENT[spec.id]}`} aria-hidden />
      <div className="p-4 sm:p-6">
        <header className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b-hair border-rule pb-3">
          <div>
            <h3 className="font-display text-[26px] font-medium leading-none text-ink">
              {spec.label}
            </h3>
            <p className="eyebrow mt-2">
              {spec.totalBits}-bit two&rsquo;s complement · {spec.min} to{" "}
              {spec.max}
            </p>
          </div>
          <div className="flex items-baseline gap-5">
            <span className="text-right">
              <span className="block font-display text-[20px] leading-none text-accent tabular-nums">
                {result.compressionRatio.toFixed(2)}×
              </span>
              <span className="eyebrow mt-1 block">smaller</span>
            </span>
            <span className="text-right">
              <span className="block font-display text-[20px] leading-none text-ink tabular-nums">
                {result.distinctCodes}
              </span>
              <span className="eyebrow mt-1 block">codes used</span>
            </span>
          </div>
        </header>

        {/* Steps 1/2 and 4/5 are narrow, so they pair up on wide screens; the
            per-value table always gets the full width. */}
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <StepAlpha result={result} />
            <StepScale result={result} />
          </div>
          <StepTable result={result} />
          <div className="grid gap-6 lg:grid-cols-2">
            <StepMetrics result={result} />
            <StepMemory result={result} />
          </div>
        </div>
      </div>
    </article>
  );
}

/* ---------------- Step 1: alpha ---------------- */

function StepAlpha({ result }: { result: QuantizationResult }) {
  const alphaValue =
    result.alphaIndex >= 0 ? result.values[result.alphaIndex].original : 0;
  return (
    <section>
      <StepHeader number={1} title="Find α, the absolute maximum" />
      {/* Display values are rounded to 6 significant digits so the FP32
          baseline's own representation error (5.2 -> 5.19999980927) does not
          drown out the quantization lesson. Exact values are in `title`. */}
      <div className="plate" title={`exact FP32 value: ${result.alpha}`}>
        α = max(|x|) = |{formatNumber(alphaValue, 6)}| ={" "}
        <span className="font-semibold text-[#D9B26A]">
          {formatNumber(result.alpha, 6)}
        </span>
      </div>
      <p className="prose-column mt-2.5 text-[15px] text-muted">
        It comes from element [{result.alphaIndex}]. α alone sets the scale, so a
        single large value dictates how every other one is stored.
      </p>
    </section>
  );
}

/* ---------------- Step 2: scale ---------------- */

function StepScale({ result }: { result: QuantizationResult }) {
  const { spec, qMax, alpha, scale } = result;
  return (
    <section>
      <StepHeader number={2} title="Compute the scale factor" />
      <div className="plate" title={`exact scale: ${scale}`}>
        <div>s = (2^(bits−1) − 1) / α</div>
        <div>
          s = (2^({spec.totalBits}−1) − 1) / {formatNumber(alpha, 6)}
        </div>
        <div>
          s = {qMax} / {formatNumber(alpha, 6)} ={" "}
          <span className="font-semibold text-[#7FB79A]">
            {formatNumber(scale, 6)}
          </span>
        </div>
      </div>
      <p className="prose-column mt-2.5 text-[15px] text-muted">
        The{" "}
        <Explain term="scale factor">
          A single FP32 number stored beside the integers. It is the conversion
          rate between the real range and the integer grid: multiply by s to
          quantize, divide by s to return. Without it the integers mean nothing.
        </Explain>{" "}
        stretches the vector so the largest magnitude lands exactly on {qMax}.
        Note that {spec.min} goes unused: the symmetric scheme spends one code to
        keep zero mapping exactly to zero.
      </p>
    </section>
  );
}

/* ---------------- Step 3: per-value table ---------------- */

function StepTable({ result }: { result: QuantizationResult }) {
  return (
    <section>
      <StepHeader number={3} title="Quantize each value" />
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">
            Per-value quantization: original, scaled, rounded integer, binary,
            dequantized value, and absolute error.
          </caption>
          <thead>
            <tr className="border-b-hair border-rule">
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                #
              </th>
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                Original
              </th>
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                × s
              </th>
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                → q
              </th>
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                Binary
              </th>
              <th scope="col" className="eyebrow py-2 pr-2.5 text-right">
                q / s
              </th>
              <th scope="col" className="eyebrow py-2 text-right">
                |error|
              </th>
            </tr>
          </thead>
          <tbody>
            {result.values.map((v) => (
              <tr
                key={v.index}
                className={`rule-top ${v.isAlpha ? "bg-accent-soft/50" : ""}`}
              >
                <td className="py-1.5 pr-2.5 text-right font-mono text-[11px] text-muted">
                  {v.index}
                </td>
                <td
                  className="py-1.5 pr-2.5 text-right font-mono text-ink tabular-nums"
                  title={`exact FP32: ${v.original}`}
                >
                  {formatNumber(v.original, 6)}
                  {v.isAlpha && (
                    <span className="ml-1.5 font-sans text-[10px] text-accent">
                      α
                    </span>
                  )}
                </td>
                <td
                  className="py-1.5 pr-2.5 text-right font-mono text-muted tabular-nums"
                  title={`exact: ${v.scaled}`}
                >
                  {formatNumber(v.scaled, 5)}
                </td>
                <td className="py-1.5 pr-2.5 text-right font-mono font-medium text-ink tabular-nums">
                  {v.quantized}
                  {v.clamped && (
                    <span className="ml-1 font-sans text-[10px] text-lossy">
                      clamped
                    </span>
                  )}
                </td>
                <td className="py-1.5 pr-2.5 text-right">
                  <span className="bg-magn-bg px-1.5 py-0.5 font-mono text-[11px] tracking-wider text-magn-fg">
                    {v.bits}
                  </span>
                </td>
                <td
                  className="py-1.5 pr-2.5 text-right font-mono text-ink-2 tabular-nums"
                  title={`exact: ${v.dequantized}`}
                >
                  {formatNumber(v.dequantized, 6)}
                </td>
                <td
                  className="py-1.5 text-right"
                  title={`exact: ${v.error}`}
                >
                  <span
                    className={`font-mono text-[12px] tabular-nums ${
                      v.error === 0
                        ? "text-exact"
                        : v.error > result.meanAbsError
                          ? "text-lossy"
                          : "text-ink-2"
                    }`}
                  >
                    {v.error === 0 ? "0" : formatNumber(v.error, 4)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="prose-column mt-2.5 text-[14px] text-muted">
        The α row is tinted — it is the one value guaranteed to survive almost
        perfectly, because the scale was built around it.
      </p>
    </section>
  );
}

/* ---------------- Step 4: metrics ---------------- */

function Metric({
  label,
  value,
  hint,
  emphasis = false,
}: {
  label: string;
  value: string;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div className="bg-leaf py-2">
      <div className="eyebrow">{label}</div>
      <div
        className={`mt-1 font-display text-[20px] leading-none tabular-nums ${
          emphasis ? "text-lossy" : "text-ink"
        }`}
      >
        {value}
      </div>
      {hint && (
        <div className="mt-1 font-sans text-[11px] text-muted">{hint}</div>
      )}
    </div>
  );
}

function StepMetrics({ result }: { result: QuantizationResult }) {
  return (
    <section>
      <StepHeader number={4} title="Aggregate error" />
      <dl className="grid grid-cols-3 gap-4 border-y-hair border-rule">
        <Metric
          label="Mean abs. error"
          value={formatNumber(result.meanAbsError, 4)}
          hint="average distance"
        />
        <Metric
          label="Max error"
          value={formatNumber(result.maxError, 4)}
          hint="worst value"
          emphasis
        />
        <Metric
          label="Total"
          value={formatNumber(result.totalError, 4)}
          hint="summed"
        />
      </dl>
      <p className="prose-column mt-2.5 text-[15px] text-muted">
        This is{" "}
        <Explain term="quantization error">
          The error from mapping a continuous range onto a small set of integer
          levels. Distinct from representation error, which comes from binary
          fractions that never terminate. Here the former dominates entirely.
        </Explain>
        , bounded by half the gap between neighbouring levels — so halving the
        number of levels roughly doubles the expected error.
      </p>
    </section>
  );
}

/* ---------------- Step 5: memory ---------------- */

function StepMemory({ result }: { result: QuantizationResult }) {
  const n = result.values.length;
  return (
    <section>
      <StepHeader number={5} title="Memory saved" />
      <div className="plate">
        <div>
          FP32 · {n} × 4 bytes ={" "}
          <span className="font-semibold">{result.originalBytes} bytes</span>
        </div>
        <div>
          {result.spec.label} · {n} × {result.spec.totalBits} ÷ 8 ={" "}
          {result.payloadBytes} bytes
        </div>
        <div>
          {"     "}+ scale (1 × FP32) = {result.scaleOverheadBytes} bytes
        </div>
        <div>
          {"     "}={" "}
          <span className="font-semibold text-[#7FB79A]">
            {result.quantizedBytes} bytes
          </span>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-4 border-y-hair border-rule">
        <Metric
          label="Compression"
          value={`${result.compressionRatio.toFixed(2)}× smaller`}
        />
        <Metric
          label="Reduction"
          value={`${result.percentReduction.toFixed(1)}%`}
        />
      </dl>

      <p className="prose-column mt-2.5 text-[15px] text-muted">
        The four-byte scale is fixed overhead: across {n} elements it costs{" "}
        {((result.scaleOverheadBytes / result.quantizedBytes) * 100).toFixed(0)}%
        of the payload, which is why the ratio sits below the theoretical{" "}
        {(32 / result.spec.totalBits).toFixed(0)}×. On a real tensor of millions
        of weights that overhead vanishes. Production systems quantize
        per-channel or per-block, storing one scale per group — a trade between
        overhead and accuracy.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Chart                                                               */
/* ------------------------------------------------------------------ */

/** Series inks, drawn from the editorial palette rather than default hues. */
const SERIES = [
  { key: "int8", label: "INT8", color: "#0E4A3A" },
  { key: "int4", label: "INT4", color: "#8A5A1A" },
  { key: "int2", label: "INT2", color: "#8C2F39" },
] as const;

/**
 * Plots original value (x) against dequantized value (y). Points on the dashed
 * y = x line survived quantization; vertical distance from it is the error.
 */
export function QuantizationChart({
  values,
  results,
}: {
  values: number[];
  results: QuantizationResult[];
}) {
  if (values.length === 0) return null;

  const maxAbs = Math.max(...values.map((v) => Math.abs(v)), 1);
  const domain: [number, number] = [-maxAbs * 1.1, maxAbs * 1.1];

  const data = results.map((r) => ({
    label: r.spec.label,
    points: r.values.map((v) => ({
      x: v.original,
      y: v.dequantized,
      error: v.error,
    })),
  }));

  return (
    <figure className="m-0 border-hair border-rule bg-leaf p-4 sm:p-6">
      <figcaption className="mb-4 max-w-column">
        <h3 className="font-display text-[22px] font-medium leading-tight text-ink">
          Where each value lands on the grid
        </h3>
        <p className="prose-column mt-2 text-[15px] text-muted">
          Horizontal: the original FP32 value. Vertical: what you get back after
          dequantizing. The dashed diagonal marks perfect reconstruction, so{" "}
          <em className="text-ink-2">
            vertical distance from it is the error
          </em>
          . Watch the INT2 points collapse onto a few horizontal bands.
        </p>
      </figcaption>

      <div className="h-[340px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 8, right: 12, bottom: 30, left: 4 }}>
            <CartesianGrid stroke="#C8D2CC" strokeDasharray="2 4" />
            <XAxis
              type="number"
              dataKey="x"
              domain={domain}
              tick={{ fontSize: 11, fill: "#5A6A64" }}
              stroke="#C8D2CC"
              label={{
                value: "Original FP32 value",
                position: "insideBottom",
                offset: -18,
                style: { fontSize: 11, fill: "#5A6A64" },
              }}
            />
            <YAxis
              type="number"
              dataKey="y"
              domain={domain}
              tick={{ fontSize: 11, fill: "#5A6A64" }}
              stroke="#C8D2CC"
              label={{
                value: "Dequantized value",
                angle: -90,
                position: "insideLeft",
                style: {
                  fontSize: 11,
                  fill: "#5A6A64",
                  textAnchor: "middle",
                },
              }}
            />
            <ZAxis range={[64, 64]} />
            {/* Perfect-reconstruction reference (y = x). */}
            <ReferenceLine
              segment={[
                { x: domain[0], y: domain[0] },
                { x: domain[1], y: domain[1] },
              ]}
              stroke="#5A6A64"
              strokeDasharray="4 4"
            />
            <ReferenceLine x={0} stroke="#C8D2CC" />
            <ReferenceLine y={0} stroke="#C8D2CC" />
            <Tooltip
              cursor={{ stroke: "#5A6A64", strokeDasharray: "2 4" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as {
                  x: number;
                  y: number;
                  error: number;
                };
                const name = payload[0].name as string;
                return (
                  <div className="border-hair border-ink bg-ink px-2.5 py-2 font-mono text-[11px] text-paper">
                    <div className="mb-1 font-sans uppercase tracking-eyebrow text-rule">
                      {name}
                    </div>
                    <div>original {formatNumber(p.x, 6)}</div>
                    <div>returned {formatNumber(p.y, 6)}</div>
                    <div className="text-[#E0A9A9]">
                      error {formatNumber(p.error, 6)}
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              verticalAlign="top"
              height={26}
              wrapperStyle={{
                fontSize: 11,
                fontFamily: "var(--font-sans)",
                textTransform: "uppercase",
                letterSpacing: "0.16em",
                color: "#5A6A64",
              }}
            />
            {data.map((series, i) => (
              <Scatter
                key={series.label}
                name={series.label}
                data={series.points}
                fill={SERIES[i].color}
                fillOpacity={0.72}
                shape="circle"
              />
            ))}
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-4 max-w-column">
        <Callout tone="insight" title="What to look for">
          With a clean vector all three precisions hug the diagonal. Introduce a
          large outlier and the INT4 and INT2 points for the <em>small</em>{" "}
          values slam onto zero: the outlier inflated α, stretching the grid so
          wide that everything small falls inside a single bucket. This is the
          central problem in real LLM quantization, and the reason production
          methods clip outliers, quantize per channel, or keep outlier channels
          at higher precision.
        </Callout>
      </div>
    </figure>
  );
}
