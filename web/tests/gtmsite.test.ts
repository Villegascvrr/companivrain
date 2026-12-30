import { existsSync } from "node:fs";
import { join } from "node:path";
import { python, onExample, root } from "./brain";

onExample("the page of go to market says what the scripts say today", () => {
  if (existsSync(join(root, "web/tools/gtm.py"))) python(["web/tools/gtm.py", "--check"]);
});
