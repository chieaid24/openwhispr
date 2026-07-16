const fs = require("fs");

const directories = ["dist", "src/dist", "node_modules/.cache"];

for (const directory of directories) {
  if (!fs.existsSync(directory)) continue;
  fs.rmSync(directory, { recursive: true, force: true });
  console.log(`Cleaned ${directory}`);
}
