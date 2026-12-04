import "server-only";
import { AirtableClient } from "@/lib/airtable/client";
import { getAirtableConfig, getDataBackend } from "@/lib/config";
import { AirtableStore } from "./airtable-store";
import { MemoryStore } from "./memory-store";
import type { DataStore } from "./store";

export type { DataStore } from "./store";

// Kept on globalThis so the dev server's hot reload doesn't reset the
// in-memory placeholder or the Airtable rate limiter.
const g = globalThis as unknown as { __nmuStore?: DataStore };

/** The app's data store. Server-only: Airtable credentials never reach the browser. */
export function getStore(): DataStore {
  const backend = getDataBackend();
  const StoreClass = backend === "memory" ? MemoryStore : AirtableStore;
  // Editing code or pulling during next dev can leave an instance of an older
  // store class on globalThis. Only reuse it if it has every method the
  // current class has (e.g. a newly added deleteProject); otherwise replace it.
  // Avoid instanceof: hot reload also recreates the class constructors.
  if (g.__nmuStore?.kind === backend && hasMethodsOf(g.__nmuStore, StoreClass)) return g.__nmuStore;
  g.__nmuStore =
    backend === "memory" ? new MemoryStore() : new AirtableStore(new AirtableClient(getAirtableConfig()));
  return g.__nmuStore;
}

function hasMethodsOf(instance: object, StoreClass: { prototype: object }): boolean {
  return Object.getOwnPropertyNames(StoreClass.prototype).every(
    (name) => name === "constructor" || typeof (instance as Record<string, unknown>)[name] === "function",
  );
}
