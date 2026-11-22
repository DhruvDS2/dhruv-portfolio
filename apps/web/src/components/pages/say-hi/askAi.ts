// Shared by the server page and the AskAiLinks island. Lives outside the "use client" module so
// the server reads a real string (values exported from a client module become client references).
export const SITE_TOKEN = "__SITE_URL__"

export interface AskAiLink { id: string; label: string; href: string; template?: string }
