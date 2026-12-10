const colors = {
  deepGreen: '#166534',
  green: '#22c55e',
  lightGreen: '#84cc16',
  yellow: '#eab308',
  orange: '#f97316',
  red: '#ef4444',
  deepRed: '#991b1b',
};

const thresholdSettings = [
  'paceGreenThrough',
  'paceYellowAt',
  'paceRedAt',
  'paceDeepRedAt',
];

function readPaceScale(config) {
  const thresholds = thresholdSettings.map((key) => config.get(key));
  const valid = thresholds.every((value, index) =>
    Number.isFinite(value) && value > (thresholds[index - 1] ?? 0) && value <= 100);
  const [green, yellow, red, deepRed] = valid
    ? thresholds
    : thresholdSettings.map((key) => config.inspect(key).defaultValue);

  return {
    valid,
    stops: [
      [0, colors.green],
      [green, colors.lightGreen],
      [yellow, colors.yellow],
      [(yellow + red) / 2, colors.orange],
      [red, colors.red],
      [deepRed, colors.deepRed],
    ],
  };
}

function getUsagePace(usedPercent, timeLeft, durationMinutes, scale) {
  if (usedPercent === null || timeLeft === null || timeLeft < 0) return undefined;

  const elapsedPercent = 100 - 100 * Math.min(1, timeLeft / (durationMinutes * 60_000));
  const overuse = usedPercent - elapsedPercent;
  if (Math.abs(overuse) < 1e-9) return { color: colors.green, overuse: 0 };
  if (overuse < 0) return { color: colors.deepGreen, overuse };

  const upperIndex = scale.stops.findIndex(([threshold]) => threshold >= overuse);
  if (upperIndex === -1) return { color: colors.deepRed, overuse };

  const [lowerThreshold, lowerColor] = scale.stops[upperIndex - 1];
  const [upperThreshold, upperColor] = scale.stops[upperIndex];
  const fraction = (overuse - lowerThreshold) / (upperThreshold - lowerThreshold);
  return { color: interpolateHex(lowerColor, upperColor, fraction), overuse };
}

function interpolateHex(start, end, fraction) {
  const channels = [1, 3, 5].map((offset) => {
    const from = parseInt(start.slice(offset, offset + 2), 16);
    const to = parseInt(end.slice(offset, offset + 2), 16);
    return Math.round(from + (to - from) * fraction).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}

module.exports = { readPaceScale, getUsagePace };
