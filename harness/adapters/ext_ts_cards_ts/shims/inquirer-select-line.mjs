// Minimal headless shim for `inquirer-select-line` (never invoked in headless mode).
export default class SelectLinePrompt {
  constructor() {
    throw new Error("inquirer-select-line is disabled in headless open-tas-bench mode");
  }
}
