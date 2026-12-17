// Minimal stand-in for the pieces of the vscode API DevPal uses.
// The extension is bundled with this module in place of "vscode" for tests.

export const state = {
  config: { devpal: {} },
  commands: new Map(),
  webviewProviders: new Map(),
  messages: [],
  lastViewShow: null,
  lastFocusCommand: false,
  failViewShow: false,
  infoMessages: [],
  errorMessages: [],
  terminals: [],
  inputBoxResult: undefined,
  activeTextEditor: undefined,
  diagnostics: [],
  requests: [],
  delays: [],
  store: new Map(),
  secrets: new Map(),
};

function readConfig(settings, key, fallback) {
  const value = key
    .split('.')
    .reduce((obj, part) => (obj == null ? undefined : obj[part]), settings);
  return value === undefined ? fallback : value;
}

function writeConfig(settings, key, value) {
  const parts = key.split('.');
  let obj = settings;
  for (const part of parts.slice(0, -1)) {
    obj[part] = obj[part] ?? {};
    obj = obj[part];
  }
  obj[parts.at(-1)] = value;
}

export const window = {
  get activeTextEditor() {
    return state.activeTextEditor;
  },
  createStatusBarItem() {
    return { text: '', tooltip: '', command: '', show() {}, hide() {} };
  },
  registerWebviewViewProvider(viewType, provider) {
    state.webviewProviders.set(viewType, provider);
    return { dispose() {} };
  },
  registerCommand(command, handler) {
    state.commands.set(command, handler);
    return { dispose() {} };
  },
  async showInformationMessage(...args) {
    state.infoMessages.push(args);
    return undefined;
  },
  async showErrorMessage(...args) {
    state.errorMessages.push(args);
    return undefined;
  },
  async showWarningMessage(...args) {
    state.infoMessages.push(args);
    return undefined;
  },
  async withProgress(_options, task) {
    return task({ report() {} });
  },
  createTerminal(options) {
    const terminal = {
      name: options?.name,
      lines: [],
      show() {},
      sendText(text) {
        this.lines.push(text);
      },
    };
    state.terminals.push(terminal);
    return terminal;
  },
  async showInputBox() {
    return state.inputBoxResult;
  },
  languages: {
    getDiagnostics() {
      return state.diagnostics;
    },
  },
};

export const workspace = {
  getConfiguration(section) {
    const settings = section === 'devpal' ? state.config.devpal : {};
    return {
      get: (key, fallback) => readConfig(settings, key, fallback),
      update: async (key, value) => writeConfig(settings, key, value),
    };
  },
  workspaceState: {
    get: (key, fallback) => state.store.get(key) ?? fallback,
    update: async (key, value) => {
      state.store.set(key, value);
    },
  },
  secrets: {
    get: async (key) => state.secrets.get(key),
    store: async (key, value) => {
      state.secrets.set(key, value);
    },
    delete: async (key) => {
      state.secrets.delete(key);
    },
  },
};

export const languages = window.languages;

export const commands = {
  registerCommand(command, handler) {
    state.commands.set(command, handler);
    return { dispose() {} };
  },
  async executeCommand(command, ...args) {
    if (command === 'vscode.view.show') {
      if (state.failViewShow) {
        throw new Error('the chat view is not available');
      }
      state.lastViewShow = [args[0], args[1]];
      return true;
    }
    if (command === 'devpal.chatView.focus') {
      state.lastFocusCommand = true;
      return true;
    }
    const handler = state.commands.get(command);
    if (handler) {
      return handler(...args);
    }
    return undefined;
  },
};

export const ViewColumn = { Active: -1, One: 1 };

export const StatusBarAlignment = { Left: 1, Right: 2 };

export const ProgressLocation = { Notification: 15, Window: 10 };

export const DiagnosticSeverity = {
  Error: 0,
  Warning: 1,
  Information: 2,
  Hint: 3,
};

export class Range {
  constructor(startLine, startChar, endLine, endChar) {
    this.start = { line: startLine, character: startChar };
    this.end = { line: endLine, character: endChar };
  }

  contains(position) {
    return (
      position.line >= this.start.line &&
      position.line <= this.end.line &&
      (position.line !== this.start.line ||
        position.character >= this.start.character) &&
      (position.line !== this.end.line ||
        position.character <= this.end.character)
    );
  }

  isBefore(other) {
    return (
      this.start.line < other.start.line ||
      (this.start.line === other.start.line &&
        this.start.character < other.start.character)
    );
  }

  isAfter(other) {
    return (
      this.start.line > other.start.line ||
      (this.start.line === other.start.line &&
        this.start.character > other.start.character)
    );
  }
}

export const Uri = {
  file: (fsPath) => ({
    fsPath,
    scheme: 'file',
    path: fsPath,
    toString: () => `file://${fsPath}`,
  }),
  parse: (value) => ({ fsPath: value, scheme: 'file', toString: () => value }),
};

export const vscode = {
  window,
  workspace,
  commands,
  languages,
  Uri,
  Range,
  StatusBarAlignment,
  ProgressLocation,
  DiagnosticSeverity,
  ViewColumn,
};

globalThis.__devpalMock = { state, vscode };