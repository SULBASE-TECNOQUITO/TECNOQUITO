// Inserta en index.html (salida "single" de Expo no usa +html.tsx) el enlace al manifest,
// los meta de PWA y un script temprano que guarda beforeinstallprompt y registra /sw.js.
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2] ?? "../worker/public/index.html";
let html = readFileSync(file, "utf8");
if (html.includes('rel="manifest"')) process.exit(0);

const early = `window.__tqInstallPrompt=null;
window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__tqInstallPrompt=e;window.dispatchEvent(new Event("tq-install-ready"));});
window.addEventListener("appinstalled",function(){window.__tqInstallPrompt=null;window.dispatchEvent(new Event("tq-installed"));});
if("serviceWorker" in navigator){window.addEventListener("load",function(){navigator.serviceWorker.register("/sw.js",{scope:"/"}).catch(function(){});});}`;

const tags = `<style>html,body{background-color:#f9f9f9;touch-action:manipulation;-webkit-text-size-adjust:100%}</style>
<link rel="manifest" href="/manifest.webmanifest">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="TecnoQuito">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>${early}</script>
`;
html = html.replace(/<meta name="viewport"[^>]*>/, (m) =>
  m.replace(/"\s*\/?>$/, ', maximum-scale=1, user-scalable=no, viewport-fit=cover" />'),
);
html = html.replace("</head>", tags + "</head>");
writeFileSync(file, html);
console.log("PWA tags injected into", file);
