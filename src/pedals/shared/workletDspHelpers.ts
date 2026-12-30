/**
 * Shared zero-GC AudioWorklet DSP primitives (Biquad filters, dB conversion, and
 * 1st-Order ADAA nonlinear saturation) reused by both the main rig SilencerProcessor
 * and every standalone single-pedal workbench processor.
 */
export const WORKLET_DSP_HELPERS_CODE = `
  setBiquad(bq, type, freq, q, gainDb, srOverride) {
    const rate = srOverride || this.sr;
    const f = Math.max(25, Math.min(rate * 0.44, freq));
    const w0 = (2 * Math.PI * f) / rate;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const A = Math.pow(10, gainDb / 40);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (type === 'hpf' || type === 'highpass') {
      b0 = (1 + cosW0) / 2;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'lpf' || type === 'lowpass') {
      b0 = (1 - cosW0) / 2;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
    } else if (type === 'lowshelf') {
      const shelfAlpha = sinW0 / Math.SQRT2;
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * shelfAlpha;
      b0 = A * ((A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = 2 * A * ((A - 1) - (A + 1) * cosW0);
      b2 = A * ((A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = (A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = -2 * ((A - 1) + (A + 1) * cosW0);
      a2 = (A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha;
    } else if (type === 'highshelf') {
      const shelfAlpha = sinW0 / Math.SQRT2;
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * shelfAlpha;
      b0 = A * ((A + 1) + (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = -2 * A * ((A - 1) + (A + 1) * cosW0);
      b2 = A * ((A + 1) + (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = (A + 1) - (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = 2 * ((A - 1) - (A + 1) * cosW0);
      a2 = (A + 1) - (A - 1) * cosW0 - twoSqrtAAlpha;
    } else {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
    }

    bq.b0 = b0 / a0;
    bq.b1 = b1 / a0;
    bq.b2 = b2 / a0;
    bq.a1 = a1 / a0;
    bq.a2 = a2 / a0;
  }

  runBiquad(bq, x) {
    const y = bq.b0 * x + bq.b1 * bq.x1 + bq.b2 * bq.x2 - bq.a1 * bq.y1 - bq.a2 * bq.y2;
    bq.x2 = bq.x1;
    bq.x1 = x;
    bq.y2 = bq.y1;
    bq.y1 = y;
    return y;
  }

  dbToLinear(db) {
    return Math.pow(10, db / 20);
  }

  linearToDb(lin) {
    return 20 * Math.log10(Math.max(lin, 1e-5));
  }

  // Numerically stable ln(cosh(x)) for overflow-free 1st-order ADAA
  logCosh(x) {
    const ax = Math.abs(x);
    return ax + Math.log(1 + Math.exp(-2 * ax)) - 0.6931471805599453;
  }

  tanhADAA(x, st) {
    const F = this.logCosh(x);
    const dx = x - st.x1;
    const y = Math.abs(dx) < 1e-5 ? Math.tanh(0.5 * (x + st.x1)) : (F - st.F1) / dx;
    st.x1 = x;
    st.F1 = F;
    return y;
  }

  triodeADAA(x, bias, st) {
    const u = x + bias;
    const F = u >= 0 ? this.logCosh(u * 1.15) / 1.15 : this.logCosh(u * 0.88) / 0.88;
    const du = u - st.x1;
    let y;
    if (Math.abs(du) < 1e-5) {
      const mid = 0.5 * (u + st.x1);
      y = mid >= 0 ? Math.tanh(mid * 1.15) : Math.tanh(mid * 0.88);
    } else {
      y = (F - st.F1) / du;
    }
    st.x1 = u;
    st.F1 = F;
    const dcOff = bias >= 0 ? Math.tanh(bias * 1.15) : Math.tanh(bias * 0.88);
    return y - dcOff;
  }

  // Randall JFET Gain Stage (2N5457 / J201): crisp high-headroom linear core with tight asymmetric knee (1st-Order ADAA)
  jfetADAA(x, bias, st) {
    const u = x + bias;
    const kp = 1.42;
    const kn = 1.12;
    const F = u >= 0 ? this.logCosh(u * kp) / kp : this.logCosh(u * kn) / kn;
    const du = u - st.x1;
    let y;
    if (Math.abs(du) < 1e-5) {
      const mid = 0.5 * (u + st.x1);
      y = mid >= 0 ? Math.tanh(mid * kp) : Math.tanh(mid * kn);
    } else {
      y = (F - st.F1) / du;
    }
    st.x1 = u;
    st.F1 = F;
    const dcOff = bias >= 0 ? Math.tanh(bias * kp) : Math.tanh(bias * kn);
    return y - dcOff;
  }

  // Randall Asymmetric Silicon + LED Diode Hard-Clipper (exact 1st-Order ADAA for razor-sharp, alias-free chainsaw grind)
  randallDiodeADAA(x, bias, st) {
    const u = x + bias;
    const kp = 2.65;
    const kn = 2.15;
    const F = u >= 0 ? this.logCosh(u * kp) / kp : this.logCosh(u * kn) / kn;
    const du = u - st.x1;
    let y;
    if (Math.abs(du) < 1e-5) {
      const mid = 0.5 * (u + st.x1);
      y = mid >= 0 ? Math.tanh(mid * kp) : Math.tanh(mid * kn);
    } else {
      y = (F - st.F1) / du;
    }
    st.x1 = u;
    st.F1 = F;
    const dcOff = bias >= 0 ? Math.tanh(bias * kp) : Math.tanh(bias * kn);
    return y - dcOff;
  }
`;
