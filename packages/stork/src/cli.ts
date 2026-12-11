#!/usr/bin/env bun
import { cli } from 'gunshi/bone';
import { define } from 'gunshi/definition';
import { runNextVersions } from './next-versions/run-next-versions.ts';

const usageText = 'Usage: stork next-versions --run <number> [--release-branch <branch>]';

const nextVersions = define({
  name: 'next-versions',
  description:
    "Give each package of a component with a pending release the release PR's version plus -next.<run>, in package.json, and print the packages as JSON",
  args: {
    run: {
      type: 'number',
      required: true,
      description: 'The number that orders the build, such as the main run number',
    },
    'release-branch': {
      type: 'string',
      default: 'release-please--branches--main',
      description: "The release PR's head branch on origin",
    },
  },
  run: async (ctx) => {
    const runNumber = ctx.values.run;

    // gunshi lets a required flag go missing, and parses a bad number as NaN.
    if (typeof runNumber !== 'number' || !Number.isSafeInteger(runNumber) || runNumber < 1) {
      console.error('stork: --run takes a whole number of 1 or more');
      console.error(usageText);
      process.exit(1);
    }

    const next = await runNextVersions({
      repoRoot: process.cwd(),
      releaseBranch: ctx.values['release-branch'],
      runNumber,
      env: process.env,
    });

    const changed = next.map((nextPackage) => ({
      folder: nextPackage.folder,
      name: nextPackage.name,
      version: nextPackage.version,
    }));

    console.log(JSON.stringify(changed));
  },
});

const usage = define({
  name: 'stork',
  run: () => {
    console.error(usageText);
    process.exit(1);
  },
});

try {
  await cli(process.argv.slice(2), usage, {
    name: 'stork',
    subCommands: { 'next-versions': nextVersions },
  });
} catch (error) {
  console.error(`stork: ${error instanceof Error ? error.message : String(error)}`);
  console.error(usageText);
  process.exit(1);
}
