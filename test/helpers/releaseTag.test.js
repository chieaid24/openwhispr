const test = require("node:test");
const assert = require("node:assert/strict");

const { validateReleaseTag } = require("../../scripts/validate-release-tag");

test("accepts a release tag matching the package version", () => {
  assert.equal(validateReleaseTag("v1.7.6", "1.7.6"), true);
});

test("rejects a release tag without the v prefix", () => {
  assert.throws(() => validateReleaseTag("1.7.6", "1.7.6"), /release tag must start with "v"/);
});

test("accepts a matching prerelease tag and package version", () => {
  assert.equal(validateReleaseTag("v2.0.0-rc.1", "2.0.0-rc.1"), true);
});

test("rejects a tag that does not match the package version", () => {
  assert.throws(
    () => validateReleaseTag("v1.7.7", "1.7.6"),
    /release tag "v1\.7\.7" does not match package version "1\.7\.6"/
  );
});
