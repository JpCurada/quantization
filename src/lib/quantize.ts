/**
 * quantize.ts — absmax (symmetric) quantization of a vector.
 *
 * The method taught here is the standard symmetric scheme:
 *
 *   alpha = max(|x|)                 the calibration constant
 *   s     = (2^(b-1) - 1) / alpha    scale: maps alpha onto the largest int
 *   q     = clamp(round(x * s))      quantize
 *   x'    = q / s                    dequantize
 *
 * Note the asymmetry in the integer range: for b bits, two's complement spans
 * [-2^(b-1), 2^(b-1)-1]. Symmetric quantization deliberately uses only
 * +/-(2^(b-1)-1) so that zero maps exactly to zero and positive and negative
 * values are treated identically. The extra negative code is left unused.
 */

import { IntFormatSpec, toBinary, toFP32, roundHalfToEven } from "./formats";

export interface QuantizedValue {
  index: number;
  /** The FP32 baseline value (input rounded through FP32). */
  original: number;
  /** value * scale, before rounding — shown so the rounding step is visible. */
  scaled: number;
  /** After rounding and clamping. */
  quantized: number;
  /** Two's complement bits of the quantized integer. */
  bits: string;
  /** quantized / scale. */
  dequantized: number;
  /** |original - dequantized|. */
  error: number;
  /** True when the rounded value fell outside the integer range. */
  clamped: boolean;
  /** True when this value is the one that defined alpha. */
  isAlpha: boolean;
}

export interface QuantizationResult {
  spec: IntFormatSpec;
  values: QuantizedValue[];
  /** max(|x|) */
  alpha: number;
  /** Index of the value that produced alpha. */
  alphaIndex: number;
  /** The largest positive integer available: 2^(bits-1) - 1. */
  qMax: number;
  scale: number;
  meanAbsError: number;
  maxError: number;
  totalError: number;
  /** Bytes for the original FP32 vector. */
  originalBytes: number;
  /** Bytes for the quantized payload, including the FP32 scale factor. */
  quantizedBytes: number;
  /** Payload only, excluding the scale — used to explain the overhead. */
  payloadBytes: number;
  scaleOverheadBytes: number;
  compressionRatio: number;
  percentReduction: number;
  /** Number of distinct integer codes actually used. */
  distinctCodes: number;
}

/** Parse a comma / whitespace separated list into numbers. */
export function parseVector(input: string): {
  values: number[];
  invalidTokens: string[];
} {
  const tokens = input
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const values: number[] = [];
  const invalidTokens: string[] = [];

  for (const token of tokens) {
    const n = Number(token);
    if (Number.isFinite(n)) {
      values.push(n);
    } else {
      invalidTokens.push(token);
    }
  }
  return { values, invalidTokens };
}

/**
 * Quantize `values` to the given integer format using absmax scaling.
 * Inputs are first rounded through FP32, since FP32 is the stated baseline.
 */
export function quantizeVector(
  rawValues: number[],
  spec: IntFormatSpec,
): QuantizationResult {
  // Treat the input as an FP32 tensor — this is the baseline we compare against.
  const values = rawValues.map(toFP32);
  const n = values.length;

  // Step 1: alpha = max absolute value.
  let alpha = 0;
  let alphaIndex = -1;
  for (let i = 0; i < n; i++) {
    const abs = Math.abs(values[i]);
    if (abs > alpha) {
      alpha = abs;
      alphaIndex = i;
    }
  }

  // Step 2: scale factor. Guard the all-zeros case, where alpha is 0 and the
  // scale would be Infinity.
  const qMax = 2 ** (spec.totalBits - 1) - 1;
  const scale = alpha === 0 ? 1 : qMax / alpha;

  // Step 3: quantize / dequantize each value.
  const out: QuantizedValue[] = values.map((original, index) => {
    const scaled = original * scale;
    const rounded =
      scaled < 0 ? -roundHalfToEven(Math.abs(scaled)) : roundHalfToEven(scaled);

    // Clamp into the two's complement range. With absmax scaling the rounded
    // value cannot exceed qMax in exact arithmetic, but rounding at the
    // boundary can nudge it, so clamp defensively.
    let quantized = rounded;
    let clamped = false;
    if (quantized > spec.max) {
      quantized = spec.max;
      clamped = true;
    } else if (quantized < spec.min) {
      quantized = spec.min;
      clamped = true;
    }

    const dequantized = alpha === 0 ? 0 : quantized / scale;

    return {
      index,
      original,
      scaled,
      quantized,
      bits: toBinary(quantized, spec.totalBits),
      dequantized,
      error: Math.abs(original - dequantized),
      clamped,
      isAlpha: index === alphaIndex,
    };
  });

  // Step 4: aggregate error metrics.
  const errors = out.map((v) => v.error);
  const totalError = errors.reduce((a, b) => a + b, 0);
  const meanAbsError = n > 0 ? totalError / n : 0;
  const maxError = n > 0 ? Math.max(...errors) : 0;

  // Step 5: memory accounting.
  // The scale factor must be stored alongside the payload, as one FP32.
  const originalBytes = n * 4;
  const payloadBytes = (n * spec.totalBits) / 8;
  const scaleOverheadBytes = 4;
  const quantizedBytes = payloadBytes + scaleOverheadBytes;

  const compressionRatio =
    quantizedBytes > 0 ? originalBytes / quantizedBytes : 0;
  const percentReduction =
    originalBytes > 0 ? ((originalBytes - quantizedBytes) / originalBytes) * 100 : 0;

  const distinctCodes = new Set(out.map((v) => v.quantized)).size;

  return {
    spec,
    values: out,
    alpha,
    alphaIndex,
    qMax,
    scale,
    meanAbsError,
    maxError,
    totalError,
    originalBytes,
    quantizedBytes,
    payloadBytes,
    scaleOverheadBytes,
    compressionRatio,
    percentReduction,
    distinctCodes,
  };
}

/** All representable dequantized levels, for drawing the quantization grid. */
export function quantizationGrid(
  spec: IntFormatSpec,
  scale: number,
): number[] {
  const qMax = 2 ** (spec.totalBits - 1) - 1;
  const levels: number[] = [];
  // Symmetric scheme only uses -qMax..qMax.
  for (let q = -qMax; q <= qMax; q++) {
    levels.push(q / scale);
  }
  return levels;
}

/** Preset vectors used by the UI buttons. */
export const PRESETS: { label: string; description: string; value: string }[] = [
  {
    label: "Clean vector",
    description:
      "Values of similar magnitude. Quantization error stays small and evenly spread.",
    value: "5.2, -3.1, 0.8, 4.4, -2.6, 1.5, -4.9, 3.3",
  },
  {
    label: "With an outlier",
    description:
      "One large value stretches alpha, so every small value collapses toward the same few codes.",
    value: "5.2, -3.1, 0.8, 127.4, -7.6, 0.05, 2.2, -1.1",
  },
  {
    label: "Tiny values",
    description:
      "All values far below 1. Absmax rescales them, so relative accuracy is preserved.",
    value: "0.012, -0.008, 0.031, -0.024, 0.005, 0.019",
  },
];

/** Random vector generator for the randomize button. */
export function randomVector(count = 8): string {
  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    // Mostly moderate values, with an occasional larger one to keep it interesting.
    const magnitude = Math.random() < 0.15 ? 40 : 8;
    const v = (Math.random() * 2 - 1) * magnitude;
    values.push(Number(v.toFixed(2)));
  }
  return values.join(", ");
}
