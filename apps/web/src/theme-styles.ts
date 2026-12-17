import type { ThemeSettings } from "../../../packages/content-contract/src/theme.js";

const palettes = {
  natural:
    "--paper:light-dark(#faf9f6,#171a1c);--ink:light-dark(#222a2e,#e9e9e4);--muted:light-dark(#596368,#acb4b7);--line:light-dark(#dcded8,#3b4245);--surface:light-dark(#f0f0ea,#22282b)",
  warm: "--paper:light-dark(#faf5eb,#201e1b);--ink:light-dark(#302820,#f5eede);--muted:light-dark(#695c4e,#c4b8a6);--line:light-dark(#d9cebd,#51493e);--surface:light-dark(#f0e9db,#2b2723)",
  slate:
    "--paper:light-dark(#f6f8fc,#141921);--ink:light-dark(#182536,#edf4ff);--muted:light-dark(#4f6074,#a7b8ce);--line:light-dark(#cbd6e4,#354255);--surface:light-dark(#e8eef6,#202a38)",
};
const fonts = {
  sans: 'system-ui,-apple-system,"Segoe UI",sans-serif',
  serif:
    'Georgia,"Songti SC","Noto Serif SC","Noto Serif CJK SC","Source Han Serif SC",STSong,SimSun,serif',
};

export function themeStyles(settings: ThemeSettings) {
  const {
    colorMode,
    accentColor,
    palette,
    fontFamily,
    contentWidth,
    fontSize,
  } = settings;
  return `:root{color-scheme:${colorMode === "system" ? "light dark" : colorMode};--accent:${accentColor};${palettes[palette]};--body-font:${fonts[fontFamily]};--reading-width:${contentWidth}px;--reading-size:${fontSize / 16}rem}${sharedStyles}`;
}

const sharedStyles = `
.site-header{position:relative}.site-header nav{align-items:center}
.site-search summary{display:grid;place-items:center;width:32px;height:36px;color:var(--muted);cursor:pointer;list-style:none}
.site-search summary::-webkit-details-marker{display:none}.site-search[open] summary,.site-search summary:hover{color:var(--ink)}
.search-panel{position:absolute;top:calc(100% - 12px);right:0;z-index:4;width:min(100%,36rem);max-height:68vh;overflow:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:10px;padding:1rem;background:var(--paper);color:var(--ink);box-shadow:0 12px 40px #16151c14;overflow-wrap:anywhere}
.site-search pagefind-input{display:block}
.site-search .search-panel{--pf-text:var(--ink);--pf-text-secondary:var(--muted);--pf-text-muted:var(--muted);--pf-background:var(--paper);--pf-border:var(--line);--pf-border-focus:var(--ink);--pf-hover:var(--surface);--pf-mark:var(--link,var(--ink));--pf-outline-focus:var(--link,var(--ink));--pf-outline-width:1px;--pf-summary-font-size:.83rem;--pf-result-title-font-size:1rem;--pf-result-excerpt-font-size:.89rem}
.search-panel pagefind-summary{display:block;margin-block:.65rem}.search-panel pagefind-results mark{text-decoration:underline;text-underline-offset:.18em}
*{box-sizing:border-box}
:root{font-family:var(--body-font);line-height:1.75}
html{background:var(--paper);color:var(--ink)}body{margin:0}a{color:inherit;text-underline-offset:.24em;overflow-wrap:anywhere}a:hover{text-decoration-thickness:2px}a:focus-visible{outline:2px solid var(--ink);outline-offset:5px}
.shell{width:min(1120px,100% - 80px);margin-inline:auto}.site-header{display:flex;justify-content:space-between;align-items:center;gap:2rem;padding-block:30px;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:12px;text-decoration:none;font-weight:700;min-width:0}.brand::before{content:"";width:11px;height:11px;flex:none;background:var(--accent);border:1px solid var(--muted);border-radius:50%}
nav{display:flex;gap:8px 24px;flex-wrap:wrap;justify-content:flex-end}nav a{text-decoration:none;color:var(--muted);font-size:.9rem}nav a[aria-current]{color:var(--ink);text-decoration:underline;text-decoration-thickness:2px}
.skip-link{position:fixed;top:-100px;left:20px;z-index:10;padding:12px 20px;background:var(--paper);border:2px solid var(--ink)}.skip-link:focus{top:12px}
main{min-height:70vh;padding-block:72px 96px;overflow-wrap:anywhere}main:focus{outline:none}.eyebrow{color:var(--muted);font-size:.75rem;letter-spacing:.16em;margin:0 0 20px}
h1,h2,h3,h4,h5,h6{line-height:1.35;text-wrap:pretty}h1{font-family:Georgia,"Songti SC","Noto Serif CJK SC",serif;font-weight:600;font-size:clamp(2rem,4vw,3.5rem);letter-spacing:-.025em;margin:0 0 28px}.home-heading{max-width:900px;margin-bottom:60px}
.home-grid.with-profile{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:72px}.section-title{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:16px}.section-title h2{font-size:1rem;margin:0}.section-title span{font-size:.8rem;color:var(--muted)}
.article-list{list-style:none;padding:0;margin:0}.article-row{padding:28px 0;border-bottom:1px solid var(--line);display:grid;grid-template-columns:32px minmax(0,1fr);gap:16px}.article-number{font-size:.75rem;font-variant-numeric:tabular-nums;color:var(--muted);padding-top:7px}.article-row h3{font-size:1.35rem;margin:0 0 9px}.article-row a{text-decoration:none}.article-row a:hover{text-decoration:underline}.article-row p{color:var(--muted);font-size:.95rem;margin:0;line-height:1.85}
.profile{align-self:start;border-top:3px solid var(--accent);padding-top:24px;max-width:40rem}.avatar{display:block;width:68px;height:68px;border-radius:50%;object-fit:cover;margin-bottom:20px}.profile h2{font-size:1.1rem;margin:0 0 12px}.profile p{font-size:.92rem;color:var(--muted);white-space:pre-line}.socials{display:flex;flex-wrap:wrap;gap:12px;font-size:.85rem;margin-top:24px}
.reading{max-width:var(--reading-width);margin-inline:auto}.back-link{display:inline-block;margin-bottom:36px;font-size:.85rem;color:var(--muted)}.prose{font-size:var(--reading-size);line-height:1.95}.prose p{margin:1.25em 0}.prose h1{margin-top:0}.prose h2{margin-top:2.3em;font-size:1.65rem}.prose h3{margin-top:1.8em;font-size:1.3rem}.prose li+li{margin-top:.45em}.prose img{display:block;max-width:100%;height:auto;margin:2rem 0;border-radius:4px}
code{font-family:ui-monospace,Consolas,monospace;font-size:.85em;background:var(--surface);padding:.15em .35em;border-radius:3px;overflow-wrap:anywhere}pre{max-width:100%;overflow-x:auto;padding:24px;background:var(--surface);border:1px solid var(--line);border-radius:6px;line-height:1.65}pre code{padding:0;overflow-wrap:normal;background:none}blockquote{border-left:3px solid var(--accent);margin:2rem 0;padding:4px 24px;color:var(--muted)}hr{border:0;border-top:1px solid var(--line);margin:2.5rem 0}
.friend-list{list-style:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;padding:0;margin:40px 0}.friend-list li{border:1px solid var(--line);border-radius:6px;padding:26px}.friend-list h2{font-size:1.15rem;margin:0 0 12px}.friend-list p{font-size:.95rem;color:var(--muted);margin:0}
#comments{border-top:1px solid var(--line);margin-top:3rem;padding-top:2rem;overflow-wrap:anywhere;font:1rem/1.6 system-ui,sans-serif}
#comments [hidden]{display:none!important}
#comments h2{font-size:1.4rem;margin:0 0 1.25rem}
#comments ol{list-style:none;padding:0;margin:0 0 1rem}
#comments li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.85rem;padding-block:1.25rem;border-bottom:1px solid var(--line);scroll-margin-block:6rem}
#comments li:target{background:var(--surface)}
#comments li p{white-space:pre-wrap;font:1rem/1.85 var(--body-font);margin:.4rem 0 0}
#comments .comment-meta,#comments .comment-row,#comments .portraits{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem .8rem}
#comments .comment-row{justify-content:space-between;gap:.85rem}
#comments .comment-meta{gap:.25rem .65rem}
#comments .comment-meta button{margin-left:auto}
#comments .github-badge{border:1px solid currentColor;padding:0 .42rem;border-radius:5px;font-size:.7rem;font-weight:600}
#comments time,#comments small,#comments [data-list-status],#comments .comment-reference{color:var(--muted);font-size:.85rem}
#comments .comment-reference{display:block;border-left:2px solid var(--line);padding-left:.65rem;margin-top:.3rem;text-decoration:none;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#comments form{display:grid;gap:1.15rem;border:1px solid var(--line);border-radius:14px;padding:clamp(1rem,3vw,1.6rem);background:color-mix(in srgb,var(--surface) 40%,transparent);margin-top:1.8rem}
#comments label,#comments legend{font-size:.88rem;font-weight:550}
#comments .comment-identity input,#comments textarea,#comments button{font:inherit;font-size:1rem;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:.55rem .85rem;max-width:100%}
#comments .comment-identity{align-items:end}
#comments .comment-identity label{flex:1 1 12rem;min-width:0;display:grid;gap:.4rem}
#comments .comment-identity .contact{flex-grow:1.5}
#comments .comment-identity small{font-weight:400}
#comments .comment-identity strong{padding-block:.55rem}
#comments .comment-identity input,#comments textarea{font-weight:400;width:100%;min-width:0}
#comments textarea{display:block;width:100%;resize:vertical;margin-top:.45rem}
#comments button{font-size:.88rem;cursor:pointer;font-weight:500}
#comments button[type=submit]{background:var(--ink);color:var(--paper);border-color:var(--ink);padding-inline:1.35rem}
#comments button.minor{background:none;color:var(--muted);border:0;padding:.25rem 0}
#comments button:disabled{opacity:.6;cursor:wait}
#comments button:hover,#comments .comment-reference:hover{text-decoration:underline;text-underline-offset:.2em}
#comments form p{margin:0;font-size:.9rem}
#comments form p:empty,#comments [data-list-status]:empty{display:none}
#comments [data-reply]{border-inline-start:3px solid var(--accent);padding-left:.75rem;font-size:.92rem}
#comments fieldset{border:0;min-width:0;padding:0;margin:0}
#comments legend{padding:0;margin:0 0 .7rem}
#comments .portraits{gap:.75rem}
#comments .portraits label{position:relative;cursor:pointer}
#comments input[type=radio]{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;margin:0}
#comments .portrait{display:grid;place-items:center;width:2.5rem;height:2.5rem;overflow:hidden;border-radius:50%;background:var(--surface);color:var(--ink);font-size:1rem;font-weight:600}
#comments .portrait :is(svg,img){display:block;width:100%;height:100%;object-fit:cover}
#comments input:checked+.portrait,#comments .portraits label:hover .portrait{outline:2px solid var(--ink);outline-offset:2px}
#comments input:focus-visible+.portrait{outline:3px dashed var(--ink);outline-offset:3px}
@media(max-width:480px){#comments li{gap:.6rem}#comments .comment-meta time{order:1;width:100%}#comments .portraits{gap:.6rem}#comments .portraits .portrait{width:2.1rem;height:2.1rem}}
@media(max-width:414px){#comments .portraits:has(input[value=github]:enabled){max-width:12rem}}
@media(max-width:370px){#comments .portraits{max-width:12rem}}
.site-footer{overflow-wrap:anywhere;flex-wrap:wrap;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:16px;padding-block:24px 36px;font-size:.8rem;color:var(--muted)}
@media(max-width:760px){.shell{width:calc(100% - 40px)}.site-header{align-items:flex-start;flex-direction:column;gap:18px;padding-block:24px}nav{justify-content:flex-start;gap:12px 22px}main{padding-block:44px 64px}.home-heading{margin-bottom:36px}.home-grid.with-profile{grid-template-columns:minmax(0,1fr);gap:44px}.profile{max-width:none}.article-row{grid-template-columns:24px minmax(0,1fr);gap:12px;padding-block:24px}.article-row h3{font-size:1.2rem}.friend-list{grid-template-columns:1fr}pre{padding:16px}}

.topic-links{display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin:.8rem 0;font-size:.92rem}.topic-links a,.topic-group{overflow-wrap:anywhere;max-width:100%}.topic-group{margin-top:2rem;scroll-margin-top:2rem}.topic-group li{margin:.5rem 0}
.category-tree{list-style:none;padding:0;margin:0;min-width:0}.category-tree ul{padding-inline-start:1rem;border-inline-start:1px solid var(--line);margin-inline-start:.4rem}.category-tree li{margin:.45rem 0}
.category-path{min-width:0;max-width:100%}.topic-index>.topic-links a span{font-size:.78em;margin-left:.35em;color:var(--muted);vertical-align:super;text-decoration:none}
.topic-heading,.topic-group li{display:flex;align-items:baseline;justify-content:space-between;gap:1em}
.topic-heading>a,.topic-group time{font-size:.84rem;white-space:nowrap;color:var(--muted)}
.topic-group:not(.topic-all):not(:target),.topic-group:target~.topic-all{display:none}
.topic-group h2,.topic-group li>a{min-width:0}.topic-group ul{list-style:none;padding:0}
.table-scroll,.math{max-width:100%;overflow-x:auto;overscroll-behavior-inline:contain}
.table-scroll,.math-scroll{margin:1.6em 0}
.prose table{width:100%;border-collapse:collapse;font-size:.92em;line-height:1.7;text-align:left;overflow-wrap:normal}
.prose :is(th,td){border-bottom:1px solid var(--line);padding:.65em .85em;vertical-align:top;min-width:6em;overflow-wrap:break-word}
.prose th{background:var(--surface);font-weight:600;text-align:inherit}
.prose .align-left{text-align:left}.prose .align-center{text-align:center}.prose .align-right{text-align:right}
.prose :is(th,td) code{overflow-wrap:normal}
.math{display:inline-block;vertical-align:middle;line-height:1.35;letter-spacing:normal;padding-block:.16em;max-inline-size:100%}
.math-scroll{display:block;padding:.45em 0}
.math math{font-family:"Cambria Math","STIX Two Math",math;font-size:1.08em}
.math-scroll math{width:max-content;margin-inline:auto}
.math .katex{display:block;min-width:max-content}
pre :is(.comment,.prolog,.doctype){color:var(--muted);font-style:italic}
pre :is(.keyword,.tag,.boolean,.deleted,.important,.directive){color:light-dark(#8a3340,#ffb7bd)}
pre :is(.string,.char,.inserted,.attr-value){color:light-dark(#216353,#9ddcc8)}
pre :is(.function,.class-name,.builtin,.selector,.attr-name){color:light-dark(#22557e,#acd5ff)}
pre :is(.number,.constant,.property,.symbol){color:light-dark(#6a438b,#dbc3fc)}
.cover,.prose img.cover{display:block;width:100%;max-height:20rem;object-fit:cover;border-radius:.6rem;margin-block:.8rem}
.article-list.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:24px;margin-top:24px}
.cards .article-row{display:block;padding:clamp(20px,3vw,36px);border:1px solid var(--line);border-top:3px solid var(--accent);border-radius:4px}
.cards .article-number{display:block;padding:0;margin-bottom:16px;letter-spacing:.16em}
.cards h3{font-size:clamp(1.3rem,2vw,1.65rem)}
.article-row time{display:block;font-size:.85rem;color:var(--muted);margin-bottom:.8rem}
.profile-top{margin-bottom:48px}.profile-top .profile{display:flow-root;max-width:none}
.profile-top .avatar{float:left;margin:0 24px 16px 0}.profile-top .socials{margin-top:12px}
.site-header>*{min-width:0}.brand{overflow-wrap:anywhere}.profile,nav,.article-row,.socials>*{min-width:0}
`;
