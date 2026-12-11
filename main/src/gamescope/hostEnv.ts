// Environment for system tools (python3, xdotool, xprop) started from the AppImage:
// its library path points at the bundled libraries, which system binaries must not load.
export function hostEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env = { ...process.env, ...extra };
  delete env.LD_LIBRARY_PATH;
  delete env.LD_PRELOAD;
  delete env.PYTHONHOME;
  delete env.PYTHONPATH;
  return env;
}
