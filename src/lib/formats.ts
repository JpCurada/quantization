/**
 * formats.ts — IEEE-754 style float encoding/decoding and two's-complement
 * integer encoding.
 *
 * Correctness strategy:
 *  - FP32 / FP64 use native Float32Array / Float64Array, so rounding is done by
 *    the CPU and is exact by construction.
 *  - FP16 and BF16 have no native JS type, so they are implemented by hand from
 *    the FP32 bit pattern. Both use round-half-to-even ("banker's rounding"),
 *    which is what IEEE-754 mandates and what real hardware does.
 *
 * Every encoder returns the raw bits AND the value that would actually be
 * stored, so the UI never has to guess.
 */

export type FloatFormatId = "fp64" | "fp32" | "fp16" | "bf16";
export type IntFormatId = "int8" | "int4" | "int2";
export type FormatId = FloatFormatId | IntFormatId;

export interface FloatFormatSpec {
  id: FloatFormatId;
  label: string;
  kind: "float";
  signBits: 1;
  exponentBits: number;
  mantissaBits: number;
  totalBits: number;
  bias: number;
  /** Largest finite magnitude representable. */
  maxFinite: number;
  /** Smallest positive *normal* value. */
  minNormal: number;
  /** Smallest positive *subnormal* value. */
  minSubnormal: number;
  blurb: string;
}

export interface IntFormatSpec {
  id: IntFormatId;
  label: string;
  kind: "int";
  totalBits: number;
  min: number;
  max: number;
  blurb: string;
}

export type FormatSpec = FloatFormatSpec | IntFormatSpec;

/** exponent field width -> bias is always 2^(e-1) - 1 in IEEE-754. */
const biasFor = (exponentBits: number) => 2 ** (exponentBits - 1) - 1;

function makeFloatSpec(
  id: FloatFormatId,
  label: string,
  exponentBits: number,
  mantissaBits: number,
  blurb: string,
): FloatFormatSpec {
  const bias = biasFor(exponentBits);
  const maxExp = 2 ** exponentBits - 2 - bias; // all-ones exponent is reserved
  const minExp = 1 - bias;
  return {
    id,
    label,
    kind: "float",
    signBits: 1,
    exponentBits,
    mantissaBits,
    totalBits: 1 + exponentBits + mantissaBits,
    bias,
    maxFinite: 2 ** maxExp * (2 - 2 ** -mantissaBits),
    minNormal: 2 ** minExp,
    minSubnormal: 2 ** minExp * 2 ** -mantissaBits,
    blurb,
  };
}

export const FP64 = makeFloatSpec(
  "fp64",
  "FP64",
  11,
  52,
  "Double precision. The JavaScript number type. Huge range and very fine precision, but 8 bytes per value.",
);
export const FP32 = makeFloatSpec(
  "fp32",
  "FP32",
  8,
  23,
  "Single precision. The historical default for neural network training and the baseline we quantize away from.",
);
export const FP16 = makeFloatSpec(
  "fp16",
  "FP16",
  5,
  10,
  "Half precision. Half the memory of FP32, but only 5 exponent bits, so large values overflow to Infinity easily.",
);
export const BF16 = makeFloatSpec(
  "bf16",
  "BF16",
  8,
  7,
  "Brain float. Keeps FP32's 8 exponent bits (same dynamic range) and sacrifices mantissa bits instead, so it rarely overflows.",
);

export const INT8: IntFormatSpec = {
  id: "int8",
  label: "INT8",
  kind: "int",
  totalBits: 8,
  min: -128,
  max: 127,
  blurb: "Two's complement 8-bit. The workhorse of post-training quantization.",
};
export const INT4: IntFormatSpec = {
  id: "int4",
  label: "INT4",
  kind: "int",
  totalBits: 4,
  min: -8,
  max: 7,
  blurb: "Two's complement 4-bit. Only 16 distinct values exist in the whole format.",
};
export const INT2: IntFormatSpec = {
  id: "int2",
  label: "INT2",
  kind: "int",
  totalBits: 2,
  min: -2,
  max: 1,
  blurb: "Two's complement 2-bit. Four values total: -2, -1, 0, 1. Included to make the tradeoff obvious.",
};

export const FLOAT_FORMATS: FloatFormatSpec[] = [FP32, FP64, FP16, BF16];
export const INT_FORMATS: IntFormatSpec[] = [INT8, INT4, INT2];
export const ALL_FORMATS: FormatSpec[] = [...FLOAT_FORMATS, ...INT_FORMATS];

export const FLOAT_FORMAT_BY_ID: Record<FloatFormatId, FloatFormatSpec> = {
  fp64: FP64,
  fp32: FP32,
  fp16: FP16,
  bf16: BF16,
};

/* ------------------------------------------------------------------ */
/* Bit helpers                                                         */
/* ------------------------------------------------------------------ */

/** Left-pad a binary string to `width`. */
export function padBits(bits: string, width: number): string {
  return bits.padStart(width, "0");
}

/**
 * Unsigned integer -> binary string of exactly `width` chars.
 * Uses BigInt so it works for the 52-bit FP64 mantissa (beyond 32-bit ops).
 */
export function toBinary(value: number | bigint, width: number): string {
  const v = typeof value === "bigint" ? value : BigInt(Math.trunc(value));
  const masked = v & ((1n << BigInt(width)) - 1n);
  return padBits(masked.toString(2), width);
}

/* ------------------------------------------------------------------ */
/* Float encoding                                                      */
/* ------------------------------------------------------------------ */

export interface FloatEncoding {
  spec: FloatFormatSpec;
  /** The full bit string, exactly spec.totalBits long. */
  bits: string;
  signBit: string;
  exponentBits: string;
  mantissaBits: string;
  /** Raw unsigned value of the exponent field. */
  exponentField: number;
  /** Unbiased exponent, only meaningful for normal numbers. */
  unbiasedExponent: number;
  /** The value that is actually stored after rounding. */
  storedValue: number;
  /** storedValue - input. */
  error: number;
  isZero: boolean;
  isSubnormal: boolean;
  isInfinite: boolean;
  isNaN: boolean;
  /** True when the input was finite but rounded to +/-Infinity. */
  overflowed: boolean;
  /** True when a non-zero input rounded all the way down to zero. */
  underflowedToZero: boolean;
}

// Shared scratch buffers. A single 8-byte buffer viewed three ways lets us move
// between float and raw bits without allocating on every keystroke.
const scratch = new ArrayBuffer(8);
const f64 = new Float64Array(scratch);
const f32 = new Float32Array(scratch);
const u32 = new Uint32Array(scratch);

/** Exact FP32 round-trip: returns the value as stored in 32 bits. */
export function toFP32(value: number): number {
  f32[0] = value;
  return f32[0];
}

/** Raw 32-bit pattern of the FP32 nearest to `value`. */
export function fp32Bits(value: number): number {
  f32[0] = value;
  return u32[0] >>> 0;
}

/** Raw 64-bit pattern of `value` as a BigInt (JS numbers are already FP64). */
export function fp64Bits(value: number): bigint {
  f64[0] = value;
  // u32[0] is the low word on little-endian, u32[1] the high word. Every
  // platform Next.js runs on is little-endian, but assemble explicitly anyway.
  const lo = BigInt(u32[0] >>> 0);
  const hi = BigInt(u32[1] >>> 0);
  return (hi << 32n) | lo;
}

/**
 * Encode an FP32 bit pattern down to a narrower format that shares FP32's
 * "shape" but has fewer exponent and/or mantissa bits.
 *
 * This single routine covers both FP16 (5e/10m) and BF16 (8e/7m) because the
 * algorithm is identical — only the widths and bias differ.
 *
 * Rounding is round-half-to-even, matching IEEE-754 and real hardware:
 *   - Look at the bits being discarded.
 *   - If they are more than half, round up.
 *   - If exactly half, round up only when doing so makes the last kept bit even.
 */
function encodeNarrowFloat(value: number, spec: FloatFormatSpec): FloatEncoding {
  const { exponentBits: eBits, mantissaBits: mBits, bias } = spec;

  const sign = value < 0 || Object.is(value, -0) ? 1 : 0;
  const signBit = String(sign);
  const expAllOnes = (1 << eBits) - 1;

  const blank = (
    expField: number,
    mantField: bigint,
    stored: number,
    flags: Partial<FloatEncoding> = {},
  ): FloatEncoding => {
    const exponentBitsStr = toBinary(expField, eBits);
    const mantissaBitsStr = toBinary(mantField, mBits);
    return {
      spec,
      bits: signBit + exponentBitsStr + mantissaBitsStr,
      signBit,
      exponentBits: exponentBitsStr,
      mantissaBits: mantissaBitsStr,
      exponentField: expField,
      unbiasedExponent: expField - bias,
      storedValue: stored,
      error: stored - value,
      isZero: stored === 0,
      isSubnormal: false,
      isInfinite: !Number.isFinite(stored) && !Number.isNaN(stored),
      isNaN: Number.isNaN(stored),
      overflowed: false,
      underflowedToZero: false,
      ...flags,
    };
  };

  // --- Special values -------------------------------------------------
  if (Number.isNaN(value)) {
    // Quiet NaN: exponent all ones, mantissa MSB set.
    return blank(expAllOnes, 1n << BigInt(mBits - 1), NaN, { isNaN: true });
  }
  if (!Number.isFinite(value)) {
    return blank(expAllOnes, 0n, value, { isInfinite: true });
  }
  if (value === 0) {
    return blank(0, 0n, sign ? -0 : 0, { isZero: true });
  }

  const magnitude = Math.abs(value);

  // --- Decompose the magnitude ---------------------------------------
  // Find e such that magnitude = m * 2^e with 1 <= m < 2.
  let exp = Math.floor(Math.log2(magnitude));
  // log2 can be off by one at powers of two due to its own rounding, so fix up.
  if (magnitude / 2 ** exp >= 2) exp += 1;
  if (magnitude / 2 ** exp < 1) exp -= 1;

  const minExp = 1 - bias; // exponent of the smallest normal

  if (exp >= minExp) {
    // ----- Normal range ------------------------------------------------
    // Scale the fraction so the mantissa bits become an integer, then round.
    const scaled = (magnitude / 2 ** exp) * 2 ** mBits; // in [2^mBits, 2^(mBits+1))
    let mantissa = roundHalfToEven(scaled) - 2 ** mBits; // strip the implicit 1
    let expField = exp + bias;

    // Rounding may have carried into the next binade (e.g. 1.111.. -> 10.000..).
    if (mantissa >= 2 ** mBits) {
      mantissa = 0;
      expField += 1;
    }

    if (expField >= expAllOnes) {
      // Rounded past the largest finite value -> Infinity.
      const stored = sign ? -Infinity : Infinity;
      return blank(expAllOnes, 0n, stored, {
        isInfinite: true,
        overflowed: true,
      });
    }

    const stored =
      (sign ? -1 : 1) * (1 + mantissa / 2 ** mBits) * 2 ** (expField - bias);
    return blank(expField, BigInt(mantissa), stored);
  }

  // ----- Subnormal range ---------------------------------------------
  // Below the smallest normal the exponent field is 0 and there is no implicit
  // leading 1; the value is 0.mantissa * 2^(1-bias).
  const scaled = magnitude / 2 ** minExp * 2 ** mBits;
  let mantissa = roundHalfToEven(scaled);

  if (mantissa >= 2 ** mBits) {
    // Rounded all the way up into the smallest normal.
    const expField = 1;
    const stored = (sign ? -1 : 1) * 2 ** minExp;
    return blank(expField, 0n, stored);
  }

  const stored = (sign ? -1 : 1) * (mantissa / 2 ** mBits) * 2 ** minExp;
  return blank(0, BigInt(mantissa), stored, {
    isSubnormal: mantissa !== 0,
    isZero: mantissa === 0,
    underflowedToZero: mantissa === 0,
  });
}

/**
 * Round to nearest integer, ties to even.
 * Math.round() rounds .5 away from zero, which is NOT what IEEE-754 does, so
 * this is implemented explicitly. Input is always non-negative here.
 */
export function roundHalfToEven(x: number): number {
  const floor = Math.floor(x);
  const diff = x - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  // Exactly halfway: pick the even neighbour.
  return floor % 2 === 0 ? floor : floor + 1;
}

/** Encode using the native FP32/FP64 machinery. */
function encodeNativeFloat(value: number, spec: FloatFormatSpec): FloatEncoding {
  const isF64 = spec.id === "fp64";
  const raw = isF64 ? fp64Bits(value) : BigInt(fp32Bits(value));
  const total = spec.totalBits;
  const bits = toBinary(raw, total);

  const signBit = bits[0];
  const exponentBits = bits.slice(1, 1 + spec.exponentBits);
  const mantissaBits = bits.slice(1 + spec.exponentBits);
  const exponentField = parseInt(exponentBits, 2);
  const mantissaValue = BigInt("0b" + mantissaBits);

  const storedValue = isF64 ? value : toFP32(value);
  const expAllOnes = (1 << spec.exponentBits) - 1;

  return {
    spec,
    bits,
    signBit,
    exponentBits,
    mantissaBits,
    exponentField,
    unbiasedExponent: exponentField - spec.bias,
    storedValue,
    error: storedValue - value,
    isZero: storedValue === 0,
    isSubnormal: exponentField === 0 && mantissaValue !== 0n,
    isInfinite: exponentField === expAllOnes && mantissaValue === 0n,
    isNaN: exponentField === expAllOnes && mantissaValue !== 0n,
    overflowed: Number.isFinite(value) && !Number.isFinite(storedValue),
    underflowedToZero: value !== 0 && storedValue === 0,
  };
}

/** Encode `value` into any of the supported float formats. */
export function encodeFloat(value: number, spec: FloatFormatSpec): FloatEncoding {
  if (spec.id === "fp32" || spec.id === "fp64") {
    return encodeNativeFloat(value, spec);
  }
  // FP16 / BF16: round the FP32 value, not the FP64 one, only when that is
  // safe. Going FP64 -> narrow directly avoids double-rounding errors, so the
  // manual encoder takes the original value.
  return encodeNarrowFloat(value, spec);
}

/**
 * Decode a bit string back into a number, using the same field layout.
 * Used by the reverse walkthrough so the decode path is real, not simulated.
 */
export function decodeFloatBits(bits: string, spec: FloatFormatSpec): number {
  const sign = bits[0] === "1" ? -1 : 1;
  const expField = parseInt(bits.slice(1, 1 + spec.exponentBits), 2);
  const mantBitsStr = bits.slice(1 + spec.exponentBits);
  const mantissa = Number(BigInt("0b" + mantBitsStr));
  const expAllOnes = (1 << spec.exponentBits) - 1;

  if (expField === expAllOnes) {
    return mantissa === 0 ? sign * Infinity : NaN;
  }
  if (expField === 0) {
    // Subnormal: no implicit leading 1.
    return sign * (mantissa / 2 ** spec.mantissaBits) * 2 ** (1 - spec.bias);
  }
  return (
    sign * (1 + mantissa / 2 ** spec.mantissaBits) * 2 ** (expField - spec.bias)
  );
}

/* ------------------------------------------------------------------ */
/* Integer encoding                                                    */
/* ------------------------------------------------------------------ */

export interface IntEncoding {
  spec: IntFormatSpec;
  bits: string;
  /** The integer actually stored (after rounding and clamping). */
  storedValue: number;
  error: number;
  /** Value after rounding but before clamping — used to explain the clamp. */
  roundedValue: number;
  clamped: boolean;
  /** Which direction the clamp went, for the warning text. */
  clampDirection: "low" | "high" | null;
  rounded: boolean;
}

/**
 * Encode a real number as a two's-complement integer of `spec.totalBits`.
 * Rounds half-to-even first (consistent with the float path), then clamps into
 * the representable range and flags that it did so.
 */
export function encodeInt(value: number, spec: IntFormatSpec): IntEncoding {
  if (!Number.isFinite(value)) {
    // Infinity/NaN have no integer representation; saturate the way hardware
    // conversion instructions typically do.
    const stored = Number.isNaN(value) ? 0 : value > 0 ? spec.max : spec.min;
    return {
      spec,
      bits: toBinary(stored, spec.totalBits),
      storedValue: stored,
      error: NaN,
      roundedValue: value,
      clamped: true,
      clampDirection: Number.isNaN(value) ? null : value > 0 ? "high" : "low",
      rounded: false,
    };
  }

  // Round half away from zero is what most people expect from "round to the
  // nearest integer" when reading a table, but IEEE and PyTorch both use
  // half-to-even. Stay consistent with the rest of the app.
  const magnitudeRounded = roundHalfToEven(Math.abs(value));
  const roundedValue = value < 0 ? -magnitudeRounded : magnitudeRounded;

  let storedValue = roundedValue;
  let clampDirection: "low" | "high" | null = null;
  if (roundedValue > spec.max) {
    storedValue = spec.max;
    clampDirection = "high";
  } else if (roundedValue < spec.min) {
    storedValue = spec.min;
    clampDirection = "low";
  }

  return {
    spec,
    bits: toBinary(storedValue, spec.totalBits),
    storedValue,
    error: storedValue - value,
    roundedValue,
    clamped: clampDirection !== null,
    clampDirection,
    rounded: roundedValue !== value,
  };
}

/** Decode a two's-complement bit string. */
export function decodeIntBits(bits: string): number {
  const width = bits.length;
  const raw = parseInt(bits, 2);
  // If the sign bit is set, subtract 2^width to get the negative value.
  return bits[0] === "1" ? raw - 2 ** width : raw;
}

/* ------------------------------------------------------------------ */
/* Formatting helpers                                                  */
/* ------------------------------------------------------------------ */

/** Human-readable number that stays honest about very small/large values. */
export function formatNumber(value: number, maxSignificant = 12): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  if (Object.is(value, -0)) return "-0";
  if (value === 0) return "0";

  const abs = Math.abs(value);
  if (abs >= 1e16 || abs < 1e-6) {
    return value.toExponential(6);
  }
  // toPrecision then strip trailing zeros so 6.75 shows as "6.75", not
  // "6.75000000000".
  const s = value.toPrecision(maxSignificant);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/** Error display: keeps the sign and uses scientific notation when tiny. */
export function formatError(error: number): string {
  if (Number.isNaN(error)) return "n/a";
  if (!Number.isFinite(error)) return error > 0 ? "+Infinity" : "-Infinity";
  if (error === 0) return "0 (exact)";
  const abs = Math.abs(error);
  const body = abs < 1e-4 ? error.toExponential(4) : formatNumber(error, 8);
  return error > 0 ? `+${body}` : body;
}

/** Bits -> bytes, shown as a fraction when sub-byte (INT4, INT2). */
export function bytesLabel(bits: number): string {
  const bytes = bits / 8;
  if (Number.isInteger(bytes)) return `${bytes} byte${bytes === 1 ? "" : "s"}`;
  return `${bytes} bytes`;
}

/** Group a bit string into chunks of `size` for readability. */
export function groupBits(bits: string, size = 4): string {
  const out: string[] = [];
  for (let i = 0; i < bits.length; i += size) {
    out.push(bits.slice(i, i + size));
  }
  return out.join(" ");
}
