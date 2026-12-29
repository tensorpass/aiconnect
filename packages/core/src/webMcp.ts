import type { ToolDefinition, ToolSource } from './types.ts';

export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean;
}

export interface WebMcpToolRegistration {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: WebMcpToolAnnotations;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

export interface ModelContext {
  registerTool: (tool: WebMcpToolRegistration) => (() => void) | void;
  unregisterTool?: (name: string) => void;
}

declare global {
  interface Document {
    modelContext?: ModelContext;
  }
  interface Navigator {
    modelContext?: ModelContext;
  }
}

export interface WebMcpGuardHooks {
  onBeforeExecute?: (
    toolName: string,
    args: Record<string, unknown>
  ) => Promise<Record<string, unknown> | void>;
  onAfterExecute?: (
    toolName: string,
    result: unknown
  ) => Promise<unknown | void>;
}

export interface RegisterWebMcpOptions {
  /** Aktifkan/nonaktifkan integrasi WebMCP */
  enabled?: boolean;
  guards?: WebMcpGuardHooks;
  /** Callback untuk kartu konfirmasi UI jika tool butuh persetujuan */
  requestApproval?: (
    tool: ToolDefinition,
    args: Record<string, unknown>
  ) => Promise<boolean>;
}

/**
 * Mengambil instance modelContext dengan prioritas:
 * 1. document.modelContext (standar terbaru)
 * 2. navigator.modelContext (Chrome < 150)
 * 3. null jika browser tidak mendukung keduanya
 */
export function resolveModelContext(): ModelContext | null {
  if (typeof document !== 'undefined' && document.modelContext?.registerTool) {
    return document.modelContext;
  }
  if (typeof navigator !== 'undefined' && navigator.modelContext?.registerTool) {
    return navigator.modelContext;
  }
  return null;
}

/**
 * Mendaftarkan tools ke agen browser melalui WebMCP.
 * Mengembalikan fungsi cleanup untuk melepas registrasi saat unmount.
 * Setelah cleanup dipanggil, browser tidak bisa lagi menjalankan tool tersebut.
 */
export async function registerToolsToWebMcp(
  source: ToolSource | ToolDefinition[],
  options: RegisterWebMcpOptions = {}
): Promise<() => void> {
  const { enabled = true, guards, requestApproval } = options;

  if (!enabled) return () => {};

  const modelContext = resolveModelContext();
  if (!modelContext) return () => {};

  const tools = Array.isArray(source) ? source : await source.listTools();
  const cleanupCallbacks: Array<() => void> = [];
  let active = true;

  const release = () => {
    active = false;
    while (cleanupCallbacks.length > 0) {
      cleanupCallbacks.pop()?.();
    }
  };

  // Menjalankan tool lewat sumbernya. Daftar definisi tidak punya sumber, jadi tidak bisa dijalankan.
  const callSource = async (name: string, args: Record<string, unknown>) => {
    if (Array.isArray(source)) {
      throw new Error(`Tool "${name}" tidak punya sumber untuk dijalankan (terdaftar dari daftar definisi).`);
    }
    return source.callTool(name, args);
  };

  try {
    for (const tool of tools) {
      const registration: WebMcpToolRegistration = {
        name: tool.name,
        description: tool.description ?? '',
        inputSchema: tool.inputSchema ?? { type: 'object' },
        annotations: {
          readOnlyHint: Boolean(tool.annotations?.readOnlyHint),
        },
        execute: async (rawArgs: Record<string, unknown>) => {
          if (!active) {
            throw new Error(`Tool "${tool.name}" sudah tidak terdaftar.`);
          }

          let args = rawArgs ?? {};

          if (guards?.onBeforeExecute) {
            const modified = await guards.onBeforeExecute(tool.name, args);
            if (modified !== undefined) args = modified;
          }

          if (requestApproval) {
            const approved = await requestApproval(tool, args);
            if (!approved) {
              throw new Error(`Execution of tool "${tool.name}" was denied by user.`);
            }
          }

          let result: unknown = await callSource(tool.name, args);

          if (guards?.onAfterExecute) {
            const modified = await guards.onAfterExecute(tool.name, result);
            if (modified !== undefined) result = modified;
          }

          return result;
        },
      };

      const unregister = await modelContext.registerTool(registration);

      cleanupCallbacks.push(() => {
      if (typeof unregister === 'function') {
      unregister();
  }   else if (typeof modelContext.unregisterTool === 'function') {
    // Promise penghapusan yang ditolak tidak boleh menjadi unhandled rejection.
    Promise.resolve(modelContext.unregisterTool(tool.name)).catch(() => {});
  }
  // Jika browser tidak memberi handle, flag `active` tetap menolak execute.
});
    }
  } catch (error) {
    // Pendaftaran gagal di tengah jalan: lepas tool yang sudah terdaftar, lalu teruskan error.
    release();
    throw error;
  }

  return release;
}