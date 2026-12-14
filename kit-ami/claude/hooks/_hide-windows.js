// Force windowsHide: true sur tous les process enfants lancés par un hook.
// Sans ça, un hook lancé sans console (app Claude, tâche planifiée) qui appelle git/node
// fait apparaître une fenêtre de terminal qui s'ouvre et se ferme.
const cp = require('child_process');
if (!cp.__hideWindowsPatched) {
  cp.__hideWindowsPatched = true;
  const isOpts = (a) => a && typeof a === 'object' && !Array.isArray(a);
  for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
    const orig = cp[name];
    if (typeof orig !== 'function') continue;
    cp[name] = function (...args) {
      const i = args.findIndex((a, k) => k > 0 && isOpts(a));
      if (i >= 0) {
        if (args[i].windowsHide === undefined) args[i] = { ...args[i], windowsHide: true };
      } else {
        const cb = typeof args[args.length - 1] === 'function' ? args.length - 1 : args.length;
        args.splice(Math.max(cb, 1), 0, { windowsHide: true });
      }
      return orig.apply(this, args);
    };
  }
}
