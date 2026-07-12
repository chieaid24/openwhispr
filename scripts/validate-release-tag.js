#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function validateReleaseTag(releaseTag, packageVersion) {
  if (typeof releaseTag !== "string" || !releaseTag.startsWith("v")) {
    throw new Error('release tag must start with "v"');
  }

  const tagVersion = releaseTag.slice(1);
  if (!SEMVER_PATTERN.test(tagVersion)) {
    throw new Error(`release tag "${releaseTag}" is not valid semantic versioning`);
  }

  if (typeof packageVersion !== "string" || !SEMVER_PATTERN.test(packageVersion)) {
    throw new Error(`package version "${packageVersion}" is not valid semantic versioning`);
  }

  if (tagVersion !== packageVersion) {
    throw new Error(
      `release tag "${releaseTag}" does not match package version "${packageVersion}"`
    );
  }

  return true;
}

function readPackageVersion(packagePath = path.join(__dirname, "..", "package.json")) {
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  return packageJson.version;
}

if (require.main === module) {
  try {
    const releaseTag = process.argv[2] || process.env.RELEASE_TAG;
    validateReleaseTag(releaseTag, readPackageVersion());
    console.log(`Validated release tag ${releaseTag}`);
  } catch (error) {
    console.error(`Release validation failed: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { validateReleaseTag };
