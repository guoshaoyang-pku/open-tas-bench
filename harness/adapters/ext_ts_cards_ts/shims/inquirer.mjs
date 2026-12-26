// Minimal headless shim for `inquirer` (never invoked during headless Hearts runs).
const inquirer = {
  registerPrompt() {},
  async prompt() {
    throw new Error("inquirer.prompt is disabled in headless open-tas-bench mode");
  },
};
export default inquirer;
export const registerPrompt = inquirer.registerPrompt;
export const prompt = inquirer.prompt;
