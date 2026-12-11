export function wheelTarget(index, count) {
  return index < 0 ? 0 : (360 - ((index + 0.5) * 360) / count) % 360;
}
