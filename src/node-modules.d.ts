// The few Node built-ins the worker and its tests use; declared here so the plugin needs no
// node_modules.
declare module 'node:fs/promises' {
  export function readFile(path: string, encoding: 'utf8'): Promise<string>
  export function readFile(path: string): Promise<Uint8Array>
  export function writeFile(path: string, data: string): Promise<void>
  export function mkdir(path: string, options: { recursive: true }): Promise<string | undefined>
  export function mkdtemp(prefix: string): Promise<string>
  export function rm(path: string, options: { recursive: true; force: true }): Promise<void>
  export function cp(source: string, destination: string, options: { recursive: true; force: true }): Promise<void>
  export function readdir(
    path: string,
    options: { withFileTypes: true }
  ): Promise<{ name: string; isDirectory(): boolean }[]>
  export function stat(path: string): Promise<{ size: number }>
}
declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
}
declare module 'node:path' {
  export function join(...segments: string[]): string
}
declare module 'node:url' {
  export function fileURLToPath(url: URL): string
}
declare const process: { env: Record<string, string | undefined> }
