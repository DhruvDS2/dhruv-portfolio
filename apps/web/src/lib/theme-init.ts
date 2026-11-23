// Light / dark: the server-safe half (lane C5). The root layout (a server component) inlines
// THEME_INIT_SCRIPT in <head>; the client half (store, hook, chooseTheme) is lib/theme.ts.
// The whole contract is ONE attribute: <html data-theme="dark|light">. The script sets it before
// paint from, in order: ?theme=dark|light (this visit only, not saved; for captures and QA), the
// saved choice (localStorage, try/catch), then prefers-color-scheme. No flash.

export type ThemeName = "dark" | "light"

export const THEME_ATTR = "data-theme"
export const THEME_STORAGE_KEY = "dp-theme"
export const THEME_PARAM = "theme"
/** Browser chrome colour per theme (<meta name="theme-color">): the --sg-bg tokens. */
export const THEME_COLOR: Record<ThemeName, string> = { dark: "#050607", light: "#E4E8EC" }

export const LIGHT_QUERY = "(prefers-color-scheme: light)"

export const THEME_INIT_SCRIPT = `(function(){var t=null,s=null;try{t=new URLSearchParams(location.search).get("${THEME_PARAM}")}catch(e){}if(t!=="light"&&t!=="dark"){try{s=localStorage.getItem("${THEME_STORAGE_KEY}")}catch(e){}t=s==="light"||s==="dark"?s:null}if(!t){try{t=matchMedia("${LIGHT_QUERY}").matches?"light":"dark"}catch(e){t="dark"}}document.documentElement.setAttribute("${THEME_ATTR}",t)})()`
