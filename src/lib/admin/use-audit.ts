"use client";

// Audit entries are written by the API for every admin change (see
// AdminAuditInterceptor in momen-api): the browser can no longer post them,
// so nobody can leave out or invent their own trail. Pages still call
// `audit(...)`; it does nothing, and the calls can be removed as pages are
// next touched.

import { useCallback } from "react";
import type { PermissionResource } from "./types";

export function useAudit() {
  return useCallback(
    (...args: [action: string, resource: PermissionResource | "system", summary: string, opts?: { resourceId?: string; before?: unknown; after?: unknown }]) => void args,
    [],
  );
}
