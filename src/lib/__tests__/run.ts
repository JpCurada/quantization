/**
 * Correctness checks for the conversion library.
 *
 * Run with:  npm test
 *
 * These assert against independently-known bit patterns (IEEE-754 reference
 * values, hand-computed encodings) rather than against the implementation's own
 * output, so they catch real errors rather than merely locking in behavior.
 */

import {
  FP16,
  FP32,
  FP64,
  BF16,
  INT2,
  INT4,
  INT8,
  encodeFloat,
  encodeInt,
  decodeFloatBits,
  decodeIntBits,
  roundHalfToEven,
} from "../formats";
import { buildForwardWalkthrough, buildReverseWalkthrough } from "../walkthrough";
import { quantizeVector, parseVector } from "../quantize";

let passed = 0;
let failed = 0;
const failures: string[] = [];

function check(name: string, actual: unknown, expected: unknown) {
  const a = String(actual);
  const e = String(expected);
  if (a === e) {
    passed++;
  } else {
    failed++;
    failures.push(`  ${name}\n    expected: ${e}\n    actual:   ${a}`);
  }
}

function checkClose(name: string, actual: number, expected: number, tol = 1e-12) {
  if (Math.abs(actual - expected) <= tol) {
    passed++;
  } else {
    failed++;
    failures.push(`  ${name}\n    expected: ${expected}\n    actual:   ${actual}`);
  }
}

/* ---------------- FP32 ---------------- */
// 6.75 = 1.10110 x 2^2 -> sign 0, exp 127+2=129=10000001, mant 1011000...
check("FP32 6.75", encodeFloat(6.75, FP32).bits,
  "01000000110110000000000000000000");
check("FP32 -6.75 sign", encodeFloat(-6.75, FP32).bits[0], "1");
check("FP32 1.0", encodeFloat(1, FP32).bits,
  "00111111100000000000000000000000");
check("FP32 -2.0", encodeFloat(-2, FP32).bits,
  "11000000000000000000000000000000");
check("FP32 0.15625", encodeFloat(0.15625, FP32).bits,
  "00111110001000000000000000000000");
check("FP32 0", encodeFloat(0, FP32).bits, "0".repeat(32));
// 0.1 is the classic non-terminating case.
check("FP32 0.1", encodeFloat(0.1, FP32).bits,
  "00111101110011001100110011001101");
check("FP32 Infinity", encodeFloat(Infinity, FP32).bits,
  "01111111100000000000000000000000");
// Largest finite FP32 ~3.4028235e38; anything past it overflows.
check("FP32 overflow flag", encodeFloat(1e39, FP32).overflowed, true);
check("FP32 overflow value", encodeFloat(1e39, FP32).storedValue, Infinity);

/* ---------------- FP64 ---------------- */
check("FP64 6.75", encodeFloat(6.75, FP64).bits,
  "0100000000011011000000000000000000000000000000000000000000000000");
check("FP64 1.0", encodeFloat(1, FP64).bits,
  "0011111111110000000000000000000000000000000000000000000000000000");
check("FP64 error is zero", encodeFloat(0.1, FP64).error, 0);

/* ---------------- FP16 ---------------- */
// 6.75 -> sign 0, exp 15+2=17=10001, mantissa 1011000000
check("FP16 6.75", encodeFloat(6.75, FP16).bits, "0100011011000000");
check("FP16 1.0", encodeFloat(1, FP16).bits, "0011110000000000");
check("FP16 -2.0", encodeFloat(-2, FP16).bits, "1100000000000000");
// Largest finite FP16 = 65504
check("FP16 65504", encodeFloat(65504, FP16).storedValue, 65504);
check("FP16 65536 overflows", encodeFloat(65536, FP16).storedValue, Infinity);
check("FP16 overflow flag", encodeFloat(70000, FP16).overflowed, true);
// Smallest positive subnormal = 2^-24 ~ 5.96e-8
checkClose("FP16 min subnormal", encodeFloat(2 ** -24, FP16).storedValue, 2 ** -24, 0);
check("FP16 subnormal flag", encodeFloat(2 ** -24, FP16).isSubnormal, true);
// Half of the min subnormal rounds to even -> zero
check("FP16 underflow to zero", encodeFloat(2 ** -26, FP16).storedValue, 0);
check("FP16 underflow flag", encodeFloat(2 ** -26, FP16).underflowedToZero, true);
// 0.1 in FP16 stores as 0.0999755859375
checkClose("FP16 0.1 stored", encodeFloat(0.1, FP16).storedValue, 0.0999755859375, 0);

/* ---------------- BF16 ---------------- */
// BF16 is the top 16 bits of FP32 (with rounding).
check("BF16 6.75", encodeFloat(6.75, BF16).bits, "0100000011011000");
check("BF16 1.0", encodeFloat(1, BF16).bits, "0011111110000000");
check("BF16 keeps FP32 range", encodeFloat(1e38, BF16).storedValue !== Infinity, true);
// BF16 of 6.75 should equal FP32's top 16 bits exactly here (no rounding needed).
check("BF16 == FP32 top bits", encodeFloat(6.75, BF16).bits,
  encodeFloat(6.75, FP32).bits.slice(0, 16));

/* ---------------- Round-half-to-even ---------------- */
check("rhte 0.5 -> 0", roundHalfToEven(0.5), 0);
check("rhte 1.5 -> 2", roundHalfToEven(1.5), 2);
check("rhte 2.5 -> 2", roundHalfToEven(2.5), 2);
check("rhte 3.5 -> 4", roundHalfToEven(3.5), 4);
check("rhte 2.4 -> 2", roundHalfToEven(2.4), 2);
check("rhte 2.6 -> 3", roundHalfToEven(2.6), 3);

/* ---------------- Decode round-trip ---------------- */
for (const v of [6.75, -6.75, 0.1, 1, -2, 1e-5, 12345.678, 0.15625]) {
  for (const spec of [FP32, FP64, FP16, BF16]) {
    const enc = encodeFloat(v, spec);
    if (Number.isFinite(enc.storedValue)) {
      checkClose(
        `roundtrip ${spec.label} ${v}`,
        decodeFloatBits(enc.bits, spec),
        enc.storedValue,
        0,
      );
    }
  }
}

/* ---------------- Integers ---------------- */
check("INT8 100", encodeInt(100, INT8).bits, "01100100");
check("INT8 -100", encodeInt(-100, INT8).bits, "10011100");
check("INT8 -1", encodeInt(-1, INT8).bits, "11111111");
check("INT8 -128", encodeInt(-128, INT8).bits, "10000000");
check("INT8 127", encodeInt(127, INT8).bits, "01111111");
check("INT8 clamp high", encodeInt(200, INT8).storedValue, 127);
check("INT8 clamp flag", encodeInt(200, INT8).clamped, true);
check("INT8 clamp low", encodeInt(-200, INT8).storedValue, -128);

check("INT4 7", encodeInt(7, INT4).bits, "0111");
check("INT4 -8", encodeInt(-8, INT4).bits, "1000");
check("INT4 -1", encodeInt(-1, INT4).bits, "1111");
check("INT4 clamp 6.75", encodeInt(6.75, INT4).storedValue, 7);
check("INT4 clamp 20", encodeInt(20, INT4).storedValue, 7);
check("INT4 clamp 20 flag", encodeInt(20, INT4).clamped, true);

check("INT2 1", encodeInt(1, INT2).bits, "01");
check("INT2 -2", encodeInt(-2, INT2).bits, "10");
check("INT2 -1", encodeInt(-1, INT2).bits, "11");
check("INT2 0", encodeInt(0, INT2).bits, "00");
check("INT2 clamp 5", encodeInt(5, INT2).storedValue, 1);

check("decode int8 10011100", decodeIntBits("10011100"), -100);
check("decode int4 1000", decodeIntBits("1000"), -8);
check("decode int2 11", decodeIntBits("11"), -1);

/* ---------------- Walkthrough ---------------- */
{
  const w = buildForwardWalkthrough(6.75, FP32);
  check("walkthrough sign", w.signBit, "0");
  check("walkthrough whole bits", w.whole.bits, "110");
  check("walkthrough whole sum", w.whole.placeValueSum, "4 + 2 = 6");
  check("walkthrough fraction bits", w.fraction?.bits, "11");
  check("walkthrough fraction terminates", w.fraction?.terminates, true);
  check("walkthrough combined", w.binaryCombined, "110.11");
  check("walkthrough power", w.power, 2);
  check("walkthrough stored exp", w.storedExponent, 129);
  check("walkthrough exp bits", w.storedExponentBits, "10000001");
  check("walkthrough final", w.finalBits, "01000000110110000000000000000000");
}
{
  // Negative, less than 1, non-terminating.
  const w = buildForwardWalkthrough(-0.1, FP32);
  check("walkthrough -0.1 sign", w.signBit, "1");
  check("walkthrough -0.1 whole", w.whole.bits, "0");
  check("walkthrough -0.1 non-terminating", w.fraction?.terminates, false);
  check("walkthrough -0.1 truncated", w.fraction?.truncated, true);
  check("walkthrough -0.1 power", w.power, -4);
  check("walkthrough -0.1 has rounding note", w.roundingNote !== null, true);
}
{
  // 0.75: whole part is zero, fraction terminates.
  const w = buildForwardWalkthrough(0.75, FP32);
  check("walkthrough 0.75 fraction bits", w.fraction?.bits, "11");
  check("walkthrough 0.75 power", w.power, -1);
  check("walkthrough 0.75 no error", w.encoding.error, 0);
}
{
  // First fraction line for 0.75 must read 0.75 x 2 = 1.5 -> 1
  const w = buildForwardWalkthrough(6.75, FP32);
  const s0 = w.fraction!.steps[0];
  check("fraction step0 input", s0.input, "0.75");
  check("fraction step0 product", s0.product, "1.5");
  check("fraction step0 bit", s0.bit, "1");
  const s1 = w.fraction!.steps[1];
  check("fraction step1 input", s1.input, "0.5");
  check("fraction step1 product", s1.product, "1.0");
  check("fraction step1 bit", s1.bit, "1");
}
{
  // Special cases must not throw and must be flagged.
  check("walkthrough zero special", buildForwardWalkthrough(0, FP32).specialCase !== null, true);
  check("walkthrough inf special", buildForwardWalkthrough(Infinity, FP32).specialCase !== null, true);
  check("walkthrough nan special", buildForwardWalkthrough(NaN, FP32).specialCase !== null, true);
}
{
  const r = buildReverseWalkthrough("01000000110110000000000000000000", FP32);
  check("reverse value", r.finalValue, 6.75);
  check("reverse unbiased", r.unbiased, 2);
  check("reverse steps count", r.steps.length, 5);
  const r2 = buildReverseWalkthrough(encodeFloat(-0.15625, FP16).bits, FP16);
  check("reverse fp16 negative", r2.finalValue, -0.15625);
}

/* ---------------- Quantization ---------------- */
{
  const { values } = parseVector("5.2, -3.1, 0.8, 10.4, -7.6, 0.05");
  check("parse count", values.length, 6);
  const q = quantizeVector(values, INT8);
  checkClose("alpha", q.alpha, 10.4, 1e-5);
  check("alpha index", q.alphaIndex, 3);
  // scale = 127 / 10.4 = 12.211538...
  checkClose("scale", q.scale, 127 / 10.4, 1e-4);
  // The alpha value itself must map exactly to qMax.
  check("alpha maps to 127", q.values[3].quantized, 127);
  // Dequantized alpha should return (near) the original.
  checkClose("alpha dequant", q.values[3].dequantized, 10.4, 1e-4);
  check("original bytes", q.originalBytes, 24);
  check("quantized bytes", q.quantizedBytes, 10); // 6 bytes + 4 byte scale
  // Zero must stay near zero under symmetric quantization.
  const qz = quantizeVector([0, 1, -1], INT8);
  check("zero stays zero", qz.values[0].quantized, 0);
  check("zero dequant", qz.values[0].dequantized, 0);
  // All-zero vector must not produce NaN/Infinity.
  const qzero = quantizeVector([0, 0, 0], INT8);
  check("all zero no NaN", Number.isFinite(qzero.values[0].dequantized), true);
  check("all zero error", qzero.meanAbsError, 0);
  // INT2 has only 3 usable codes in the symmetric scheme (-1, 0, 1).
  const q2 = quantizeVector([4, -4, 1, 0], INT2);
  check("int2 qMax", q2.qMax, 1);
  check("int2 alpha maps to 1", q2.values[0].quantized, 1);
  check("int2 negative alpha", q2.values[1].quantized, -1);
  // INT4 range check
  const q4 = quantizeVector([8, -8, 2], INT4);
  check("int4 qMax", q4.qMax, 7);
  check("int4 alpha maps to 7", q4.values[0].quantized, 7);
  check("int4 bits width", q4.values[0].bits.length, 4);
}
{
  // Compression ratio sanity: 1024 FP32 values -> INT8 should be ~4x.
  const big = Array.from({ length: 1024 }, (_, i) => Math.sin(i));
  const q = quantizeVector(big, INT8);
  check("big original bytes", q.originalBytes, 4096);
  check("big quantized bytes", q.quantizedBytes, 1028);
  check("ratio ~4x", q.compressionRatio.toFixed(2), "3.98");
}

/* ---------------- Report ---------------- */
console.log(`\n  ${passed} passed, ${failed} failed\n`);
if (failures.length) {
  console.log("Failures:\n" + failures.join("\n\n") + "\n");
  process.exit(1);
}
