import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import readPackageManifest from './read-package-manifest.js';

// A published test kit, such as `@zgeoff/testing`, is test code from end to end, though its code
// sits in `src/` and not in a `test-utils` folder. The nearest package.json inside the file's
// checkout names the package; the rule reads it again for each file, so an edit takes effect at once.
export default function probeTestKit(filename, root) {
  const directory = resolvePackageDirectory(filename, root);

  return directory !== null && isTestKitName(readPackageManifest(directory).name);
}

function resolvePackageDirectory(filename, root) {
  for (let directory = dirname(filename); ; directory = dirname(directory)) {
    if (existsSync(join(directory, 'package.json'))) {
      return directory;
    }

    if (directory === root || dirname(directory) === directory) {
      return null;
    }
  }
}

// npm allows only lowercase, URL-safe characters in a scope
const testKitNamePattern = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?testing$/u;

function isTestKitName(name) {
  return typeof name === 'string' && testKitNamePattern.test(name);
}
