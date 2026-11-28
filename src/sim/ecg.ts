/** Illustrative normalized ECG, phase0=QRS/end-diastole, shared with anatomy. */
export function ecgVoltage(phase: number): number {
  const p = (((Number.isFinite(phase) ? phase : 0) % 1) + 1) % 1;
  const wave = (center: number, width: number, amplitude: number) => {
    const distance = Math.abs(p - center);
    const periodic = Math.min(distance, 1 - distance);
    return amplitude * Math.exp(-((periodic / width) ** 2));
  };
  return (
    wave(0, 0.012, 1.2) +
    wave(0.982, 0.008, -0.22) +
    wave(0.024, 0.009, -0.42) +
    wave(0.3, 0.058, 0.32) +
    wave(0.87, 0.033, 0.17)
  );
}
