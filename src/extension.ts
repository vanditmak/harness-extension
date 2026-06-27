import * as vscode from "vscode";
import { HarnessPanel } from "./panel/HarnessPanel";

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.commands.registerCommand("harness.open", () => {
      HarnessPanel.show(context.extensionUri);
    })
  );
}

export function deactivate() {}
