const vscode = require('vscode');
const { readUsage } = require('./codex');
const { readPaceScale, getUsagePace } = require('./pace');

const section = 'codexUsage';
const formatPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const tooltipLineBreak = '  \n';

function activate(context) {
  const items = [
    createStatusItem('limits', 'Codex Usage', 30),
    createStatusItem('fiveHourPace', 'Codex 5-hour Usage Pace', 29.99),
    createStatusItem('weekly', 'Codex Weekly Usage', 29.98),
    createStatusItem('weeklyPace', 'Codex Weekly Usage Pace', 29.97),
  ];
  const [mainItem, ...secondaryItems] = items;
  showLoading();

  let timer;
  let request;
  let usage;
  let refreshError;
  let disposed = false;

  function showLoading() {
    mainItem.text = '$(sync~spin) Codex usage';
    mainItem.tooltip = undefined;
    mainItem.accessibilityInformation = { label: 'Loading Codex usage' };
    mainItem.show();
    secondaryItems.forEach((item) => item.hide());
  }

  function updateDisplay() {
    const scale = readPaceScale(vscode.workspace.getConfiguration(section));
    render(items, usage, refreshError, scale);
  }

  async function refresh() {
    if (request || disposed) return;
    clearTimeout(timer);
    const config = vscode.workspace.getConfiguration(section);
    const controller = new AbortController();
    request = controller;
    try {
      const executable = config.get('executable').trim() || 'codex';
      const limits = await readUsage(executable, context.extension.packageJSON.version, controller.signal);
      if (controller.signal.aborted) return;
      usage = { limits, checkedAt: new Date() };
      refreshError = undefined;
      updateDisplay();
    } catch (error) {
      if (!controller.signal.aborted) {
        refreshError = error.message;
        updateDisplay();
      }
    } finally {
      if (request === controller) {
        request = undefined;
        const minutes = config.get('refreshIntervalMinutes');
        timer = setTimeout(refresh, Math.max(1, Math.min(60, minutes)) * 60_000);
      }
    }
  }

  const displayTimer = setInterval(() => {
    if (usage) updateDisplay();
  }, 60_000);

  context.subscriptions.push(
    ...items,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(section)) return;
      const executableChanged = event.affectsConfiguration('codexUsage.executable');
      if (!executableChanged && !event.affectsConfiguration('codexUsage.refreshIntervalMinutes')) {
        if (usage) updateDisplay();
        return;
      }
      request?.abort();
      request = undefined;
      if (executableChanged) {
        usage = undefined;
        refreshError = undefined;
        showLoading();
      }
      void refresh();
    }),
    {
      dispose() {
        disposed = true;
        clearTimeout(timer);
        clearInterval(displayTimer);
        request?.abort();
        request = undefined;
      },
    },
  );
  void refresh();
}

function createStatusItem(id, name, priority) {
  const item = vscode.window.createStatusBarItem(`codexUsage.${id}`, vscode.StatusBarAlignment.Right, priority);
  item.name = name;
  return item;
}

function render(items, usage, error, scale) {
  const [mainItem, ...secondaryItems] = items;
  if (!usage) {
    mainItem.text = '$(warning) Codex usage unavailable';
    mainItem.accessibilityInformation = { label: 'Codex usage unavailable' };
    const tooltip = new vscode.MarkdownString(`**Codex usage unavailable**${tooltipLineBreak}`);
    tooltip.appendText(error);
    tooltip.appendMarkdown(tooltipLineBreak);
    tooltip.appendText('Last update unavailable');
    mainItem.tooltip = tooltip;
    secondaryItems.forEach((item) => item.hide());
    return;
  }

  const now = Date.now();
  const age = Math.floor((now - usage.checkedAt.getTime()) / 60_000);
  const lastUpdate = age < 1 ? 'Last update just now' : `Last update ${formatDuration(age)} ago`;
  usage.limits.forEach((limit, index) => {
    const { label } = limit;
    const labelItem = items[index * 2];
    const dotItem = items[index * 2 + 1];
    const details = describeLimit(limit, now, scale);
    const { usageText, pace, paceText } = details;
    const tooltip = createTooltip(label, details, lastUpdate, error, scale.valid);
    const prefix = index === 0 ? `${error ? '$(warning) ' : ''}Codex ` : '';
    labelItem.text = `${prefix}${label} ${usageText ?? '—'}`;
    labelItem.accessibilityInformation = {
      label: `Codex ${label}, ${usageText ?? 'Usage unavailable'}${paceText ? `, ${paceText}` : ''}${error ? ', last known value' : ''}`,
    };
    labelItem.tooltip = tooltip;
    labelItem.show();
    if (pace) {
      dotItem.text = '●';
      dotItem.color = pace.color;
      dotItem.accessibilityInformation = { label: `Codex ${label}, ${paceText}` };
      dotItem.show();
    } else {
      dotItem.hide();
    }
  });
}

function createTooltip(label, details, lastUpdate, error, validScale) {
  const shortWindow = label === '5h';
  const { usageText, timeLeft, pace, paceText } = details;
  const tooltip = new vscode.MarkdownString('');
  tooltip.supportHtml = true;
  tooltip.appendText(usageText ?? 'Usage unavailable');
  tooltip.appendMarkdown(tooltipLineBreak);
  tooltip.appendText(formatReset(timeLeft, shortWindow));
  if (pace) {
    tooltip.appendMarkdown(`${tooltipLineBreak}<span style="color:${pace.color};">●</span> `);
    tooltip.appendText(paceText);
  }
  if (!validScale) {
    tooltip.appendMarkdown(tooltipLineBreak);
    tooltip.appendText('Using default pace thresholds. Set the Green, Yellow, Red, and Deep Red thresholds in increasing order above 0 and up to 100.');
  }
  if (error) {
    tooltip.appendMarkdown(tooltipLineBreak);
    tooltip.appendText(error);
  }
  tooltip.appendMarkdown(tooltipLineBreak);
  tooltip.appendText(lastUpdate);
  return tooltip;
}

function describeLimit({ usedPercent, resetsAt, durationMinutes }, now, scale) {
  const timeLeft = Number.isFinite(resetsAt) ? resetsAt * 1000 - now : null;
  const pace = getUsagePace(usedPercent, timeLeft, durationMinutes, scale);
  return {
    usageText: usedPercent === null ? null : `${formatPercent.format(usedPercent / 100)} used`,
    timeLeft,
    pace,
    paceText: pace && formatPace(pace.overuse),
  };
}

function formatPace(overuse) {
  if (overuse === 0) return 'On pace with linear usage';
  const magnitude = Math.abs(overuse) / 100;
  const difference = magnitude < 0.001
    ? `Less than ${formatPercent.format(0.001)}`
    : formatPercent.format(magnitude);
  return `${difference} ${overuse > 0 ? 'above' : 'below'} linear usage`;
}

function formatReset(milliseconds, shortWindow) {
  if (milliseconds === null) return 'Reset time unavailable';
  if (milliseconds <= 0) return 'Reset due';

  const minutes = Math.floor(milliseconds / 60_000);
  if (minutes === 0) return 'Less than a minute to reset';
  if (shortWindow) {
    const hours = Math.floor(minutes / 60);
    const minutePart = String(minutes % 60).padStart(2, '0');
    return `${hours}:${minutePart} to reset`;
  }
  return `${formatDuration(minutes)} to reset`;
}

function formatDuration(minutes) {
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const totalHours = Math.floor(minutes / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  const parts = [];
  if (days) parts.push(`${days} day${days === 1 ? '' : 's'}`);
  if (hours) parts.push(`${hours} hour${hours === 1 ? '' : 's'}`);
  return parts.join(' ');
}

module.exports = { activate };
