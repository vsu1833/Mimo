export const THEME_STORAGE_KEY = "theme";

/**
 * Inline script run before first paint so the correct theme is applied without
 * a flash. Kept dependency-free and wrapped in try/catch (storage can be
 * unavailable in private modes).
 */
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.toggle("dark",d);r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;
