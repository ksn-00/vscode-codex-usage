const { spawn } = require('node:child_process');
const { homedir } = require('node:os');
const { createInterface } = require('node:readline');

const windows = [
  { label: '5h', minutes: 5 * 60 },
  { label: 'Weekly', minutes: 7 * 24 * 60 },
];

function readUsage(executable, version, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['app-server'], {
      cwd: homedir(),
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const lines = createInterface({ input: child.stdout });
    const timeout = setTimeout(() => {
      finish(new Error('Codex CLI timed out while reading usage.'));
    }, 20_000);
    let finished = false;
    let pendingId = 1;

    function finish(error, result) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      lines.close();
      child.stdin.destroy();
      child.kill();
      if (error) reject(error);
      else resolve(result);
    }

    function cancel() {
      finish(new Error('Usage refresh cancelled.'));
    }

    function send(message) {
      child.stdin.write(JSON.stringify(message) + '\n');
    }

    child.on('error', (error) => {
      const message = error.code === 'ENOENT'
        ? 'Codex CLI was not found. Set Codex Usage: Executable to its absolute path.'
        : 'Could not start Codex CLI. Check Codex Usage: Executable.';
      finish(new Error(message));
    });
    child.on('close', () => finish(new Error('Codex CLI exited before returning usage.')));
    child.stdin.on('error', () => finish(new Error('Could not write to Codex CLI.')));

    lines.on('line', (line) => {
      let response;
      try {
        response = JSON.parse(line);
      } catch {
        return;
      }
      if (response?.id !== pendingId || response.method) return;
      if (response.error) {
        const message = pendingId === 1
          ? 'Could not initialize Codex App Server. Check your Codex CLI version.'
          : 'Codex could not read usage. Check your ChatGPT sign-in and connection.';
        finish(new Error(message));
        return;
      }
      if (pendingId === 1) {
        pendingId = 2;
        send({ method: 'initialized' });
        send({ id: 2, method: 'account/rateLimits/read' });
        return;
      }
      finish(null, selectWindows(response.result));
    });

    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) {
      cancel();
      return;
    }
    send({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'vscode_codex_usage', title: 'Codex Usage', version } },
    });
  });
}

function selectWindows(result) {
  const legacy = result?.rateLimits;
  const bucket = result?.rateLimitsByLimitId?.codex
    ?? (legacy?.limitId && legacy.limitId !== 'codex' ? null : legacy);
  const candidates = [bucket?.primary, bucket?.secondary];
  return windows.map(({ label, minutes }) => {
    const window = candidates.find((candidate) =>
      candidate?.windowDurationMins === minutes && Number.isFinite(candidate.usedPercent));
    return {
      label,
      durationMinutes: minutes,
      usedPercent: window ? Math.min(100, Math.max(0, window.usedPercent)) : null,
      resetsAt: window?.resetsAt ?? null,
    };
  });
}

module.exports = { readUsage };
