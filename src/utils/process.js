const { spawn } = require("child_process");

/**
 * Terminate a child process across supported platforms.
 *
 * @param {import("child_process").ChildProcess} proc
 * @param {NodeJS.Signals} signal
 */
function killProcess(proc, signal = "SIGTERM") {
  if (!proc || proc.exitCode !== null) return;

  try {
    if (process.platform === "win32") {
      if (signal === "SIGKILL") {
        const taskkill = spawn("taskkill", ["/pid", proc.pid.toString(), "/f", "/t"], {
          stdio: "ignore",
          windowsHide: true,
        });
        taskkill.on("error", () => {});
      } else {
        proc.kill();
      }
    } else {
      proc.kill(signal);
    }
  } catch {
    // The process may already have exited.
  }
}

module.exports = { killProcess };
