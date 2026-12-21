/**
 * Polyfill para tests que importan módulos internos de next/* FUERA del
 * runtime de Next (tsx directo). Next busca globalThis.AsyncLocalStorage
 * al crear sus ALS (node_modules/next/dist/server/app-render/async-local-storage.js)
 * y sin él usa FakeAsyncLocalStorage que lanza
 * «Invariant: AsyncLocalStorage accessed in runtime where it is not available».
 *
 * DEBE importarse PRIMERO (antes de cualquier import de next/*) para que la
 * evaluación ESM lo ejecute antes de cargar la cadena de next.
 */
import { AsyncLocalStorage } from "node:async_hooks";

(globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage =
  AsyncLocalStorage;
