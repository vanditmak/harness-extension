import * as vscode from "vscode";
import { detectModels } from "../ai/models";
import { detectCliAgents } from "../ai/cliAgents";
import { generateHarness, generateFollowups } from "../generator";
import { runHarness } from "../runner";
import { exportHarness } from "../exporter";
import type { WebviewToHost, HostToWebview } from "../shared/protocol";

export class HarnessPanel {
  public static current: HarnessPanel | undefined;
  private static readonly viewType = "harness.studio";

  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private disposables: vscode.Disposable[] = [];
  private runCancel?: vscode.CancellationTokenSource;

  public static show(extensionUri: vscode.Uri) {
    const column = vscode.window.activeTextEditor?.viewColumn ?? vscode.ViewColumn.One;
    if (HarnessPanel.current) {
      HarnessPanel.current.panel.reveal(column);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      HarnessPanel.viewType,
      "Harness Studio",
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, "dist", "webview")],
      }
    );
    HarnessPanel.current = new HarnessPanel(panel, extensionUri);
  }

  private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.panel.webview.html = this.getHtml(this.panel.webview);

    this.panel.webview.onDidReceiveMessage(
      (msg: WebviewToHost) => this.handleMessage(msg),
      undefined,
      this.disposables
    );

    // Copilot registers its models lazily; re-detect and push to the UI
    // whenever the set of available chat models changes.
    this.disposables.push(
      vscode.lm.onDidChangeChatModels(() => void this.sendModels())
    );

    this.panel.onDidDispose(() => this.dispose(), undefined, this.disposables);
  }

  private post(msg: HostToWebview) {
    this.panel.webview.postMessage(msg);
  }

  private async sendModels() {
    const models = await detectModels();
    this.post({ type: "models", models });
    const clis = await detectCliAgents();
    this.post({ type: "cliAgents", clis });
  }

  private async handleMessage(msg: WebviewToHost) {
    switch (msg.type) {
      case "ready":
      case "requestModels": {
        await this.sendModels();
        break;
      }
      case "requestFollowups": {
        const questions = await generateFollowups(msg.harnessType, msg.requirement);
        this.post({ type: "followups", questions });
        break;
      }
      case "generate": {
        this.post({ type: "generating" });
        try {
          const harness = await generateHarness({
            harnessType: msg.harnessType,
            requirement: msg.requirement,
            answers: msg.answers,
          });
          this.post({ type: "generated", harness });
        } catch (err: any) {
          this.post({ type: "generateError", message: String(err?.message ?? err) });
        }
        break;
      }
      case "run": {
        this.runCancel?.cancel();
        this.runCancel = new vscode.CancellationTokenSource();
        try {
          await runHarness(msg.harness, this.runCancel.token, {
            onState: (states) => this.post({ type: "runState", states }),
            onChunk: (commandId, agentName, chunk) =>
              this.post({ type: "runChunk", commandId, agentName, chunk }),
            onDone: () => this.post({ type: "runDone" }),
          });
        } catch (err: any) {
          this.post({ type: "error", message: String(err?.message ?? err) });
        }
        break;
      }
      case "cancelRun": {
        this.runCancel?.cancel();
        break;
      }
      case "export": {
        try {
          const path = await exportHarness(msg.harness);
          this.post({ type: "exported", path });
          vscode.window.showInformationMessage(`Harness exported to ${path}`);
        } catch (err: any) {
          this.post({ type: "error", message: String(err?.message ?? err) });
        }
        break;
      }
      case "info": {
        vscode.window.showInformationMessage(msg.message);
        break;
      }
    }
  }

  private getHtml(webview: vscode.Webview): string {
    const base = vscode.Uri.joinPath(this.extensionUri, "dist", "webview");
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(base, "main.js"));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(base, "main.css"));
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `font-src ${webview.cspSource}`,
      `img-src ${webview.cspSource} https: data:`,
    ].join("; ");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>Harness Studio</title>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" type="module" src="${scriptUri}"></script>
</body>
</html>`;
  }

  public dispose() {
    HarnessPanel.current = undefined;
    this.runCancel?.cancel();
    this.panel.dispose();
    while (this.disposables.length) {
      this.disposables.pop()?.dispose();
    }
  }
}

function getNonce(): string {
  let text = "";
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}
