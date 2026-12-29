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
.friend-list{list-style:none;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;padding:0;margin:40px 0}.friend-avatar{display:grid;place-items:center;width:52px;height:52px;object-fit:cover;border-radius:50%;background:color-mix(in srgb,var(--ink) 8%,transparent);color:var(--muted);font:1.35rem Georgia,serif}
.friend-list li{display:grid;grid-template-columns:52px minmax(0,1fr);align-items:center;gap:16px;overflow-wrap:anywhere;border:1px solid var(--line);border-radius:6px;padding:26px}.friend-list h2{font-size:1.15rem;margin:0 0 12px}.friend-list h2:last-child{margin:0}.friend-list p{font-size:.95rem;color:var(--muted);margin:0}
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

export const commentStyles = `
#comments{--comment-line:color-mix(in srgb,var(--ink) 14%,transparent);--comment-rule:color-mix(in srgb,var(--ink) 24%,transparent);--comment-focus:color-mix(in srgb,var(--link,var(--accent)) 65%,var(--ink));border-top:1px solid var(--comment-line);margin-top:3.5rem;padding-top:2rem;color:var(--ink);overflow-wrap:anywhere;font:400 1rem/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;letter-spacing:normal;container-type:inline-size}
#comments [hidden],#comments :is(ol,[data-list-status],[role=status],[data-count]):empty{display:none!important}
#comments h2{font-family:inherit;font-size:1.25rem;line-height:1.5;font-weight:600;letter-spacing:normal;margin:0 0 .5rem;display:flex;align-items:center;gap:.65rem}
#comments [data-count]{background:color-mix(in srgb,var(--ink) 7%,transparent);padding:0 .55rem;border-radius:1rem;color:var(--muted);font-size:.875rem;font-weight:500;font-variant-numeric:tabular-nums}
#comments ol{list-style:none;padding:0;margin:0}
#comments li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.9rem;padding-block:1.25rem;scroll-margin-block:6rem}
#comments li+li{border-top:1px solid var(--comment-line)}
#comments li:target .portrait{outline:2px solid var(--comment-focus);outline-offset:3px}
#comments li p{white-space:pre-wrap;line-height:1.8;margin:.35rem 0 0}
#comments .comment-row,#comments .comment-meta,#comments [data-reply]{display:flex;align-items:center;gap:.65rem;flex-wrap:wrap}
#comments .comment-row{justify-content:space-between}
#comments .anonymous-option{display:inline-flex;align-items:center;gap:.5rem;width:fit-content;cursor:pointer;font-size:.9rem;min-height:2rem}
#comments .anonymous-option input{width:1rem;height:1rem;margin:0;accent-color:var(--comment-focus);cursor:pointer}
#comments .comment-author{display:flex;align-items:center;gap:.85rem;flex-wrap:wrap;border:0;margin:0;padding:0;min-width:0}
#comments .comment-meta{row-gap:.1rem;font-size:.9375rem;line-height:1.45}
#comments strong{font-weight:600}
#comments .github-badge{padding:0 .42em;border:1px solid var(--comment-rule);border-radius:.22rem;font-size:.75rem;color:var(--muted);font-weight:500}
#comments time,#comments small,#comments .comment-reference{color:var(--muted);font-size:.8125rem;font-weight:400}
#comments time{font-variant-numeric:tabular-nums}
#comments .comment-reference{display:block;border-left:2px solid color-mix(in srgb,var(--ink) 23%,transparent);padding-inline-start:.7rem;margin:.65rem 0;text-decoration:none;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#comments .comment-reference:hover{color:var(--ink)}
#comments .comment-compose{margin-top:1.6rem}
#comments form{display:grid;grid-template-columns:minmax(0,1fr);gap:1rem;background:var(--paper);border:1px solid var(--comment-line);border-radius:1rem;padding:1.35rem 1.5rem}
#comments h3{line-height:1.5;margin:0;font-family:inherit;font-weight:600;font-size:1.0625rem;letter-spacing:normal}
#comments :is(button,summary){display:inline-flex;align-items:center;justify-content:center;gap:.45rem;font:inherit;font-size:.875rem;font-weight:500;line-height:1.5;cursor:pointer;padding:.5rem .85rem;min-height:2.375rem;background:none;border:1px solid var(--comment-rule);border-radius:.55rem;color:inherit}
#comments .comment-icon{width:1.1em;height:1.1em;flex:none}
#comments [data-auth]{font-size:.8125rem;padding-inline:.65rem;gap:.35rem}
#comments button:hover{color:var(--comment-focus);border-color:currentColor}
#comments button:disabled{opacity:.55;cursor:wait}
#comments button.minor{font-size:.8125rem;background:none;color:var(--muted);border:0;padding:0;min-height:2rem;gap:.35rem;margin-left:auto}
#comments :is(button.minor,summary):hover{color:var(--comment-focus)}
#comments button[type=submit]{border:0;background:var(--ink);color:var(--paper);min-height:2.5rem;padding-inline:1.15rem}
#comments button[type=submit]:hover{background:color-mix(in srgb,var(--ink) 85%,var(--paper))}
#comments :is(button,summary):focus-visible{outline:2px solid var(--comment-focus);outline-offset:3px}
#comments .comment-identity{flex:1 1 18rem;display:grid;grid-template-columns:minmax(0,1fr) minmax(10.5rem,1.2fr);gap:.75rem;min-width:0}
#comments .comment-identity input,#comments textarea{display:block;width:100%;min-width:0;padding:.55rem .8rem;font:inherit;font-size:.9375rem;line-height:1.55;color:inherit;background:color-mix(in srgb,var(--ink) 2%,var(--paper));border:1px solid var(--comment-line);border-radius:.55rem}
#comments [data-account]{display:flex;align-items:center;font-size:.9375rem}
#comments textarea{resize:vertical;min-height:7.5rem;padding:.85rem 1rem;line-height:1.7;font-size:1rem}
#comments .comment-identity input:focus,#comments textarea:focus{outline:2px solid color-mix(in srgb,var(--comment-focus) 12%,transparent);border-color:var(--comment-focus);background:var(--paper)}
#comments :is(input,textarea)::placeholder{color:var(--muted);opacity:.82}
#comments [data-reply]{margin:0 0 .35rem;color:var(--muted);font-size:.875rem;gap:.5rem;flex-wrap:nowrap}
#comments [data-reply] span{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#comments [data-reply] button{flex:none}
.annotation-tools,.annotation-panel,.annotation-marker{font:500 .875rem/1.55 system-ui,sans-serif;letter-spacing:normal;color:var(--ink)}
.annotation-tools,.annotation-panel{position:fixed;z-index:6;inset:auto;margin:0;padding:0;max-width:calc(100vw - 16px);background:var(--paper);border:1px solid var(--line);border-radius:.6rem;box-shadow:0 4px 20px #16151c20;overflow-wrap:anywhere}
.annotation-tools[hidden],.annotation-tools [hidden],.annotation-tools span:empty{display:none}
.annotation-tools span{display:block;padding:.6rem .95rem}
.annotation-tools button{display:grid;place-items:center;width:2.5rem;height:2.5rem;padding:0;border:0;border-radius:inherit;background:none;color:inherit;font-size:1.125rem}
@media(pointer:coarse){.annotation-tools button{width:2.75rem;height:2.75rem}}
.annotation-tools button,.annotation-marker{cursor:pointer}
.annotation-tools button:hover,.annotation-panel a:hover{background:var(--surface)}
.annotation-tools .comment-icon,.annotation-marker .comment-icon{width:1.1em;height:1.1em;flex:none}
.prose::highlight(annotations){text-decoration:underline dotted color-mix(in srgb,var(--link,var(--accent)) 65%,var(--ink))}
.prose::highlight(annotation-draft),.prose::highlight(annotation-focus){background-color:color-mix(in srgb,var(--link,var(--accent)) 27%,transparent)}
.annotation-marker{display:inline-flex;align-items:center;gap:.22rem;vertical-align:middle;margin-inline-start:.35rem;padding:.32rem .45rem;line-height:1;background:none;color:var(--muted);border:0;border-radius:.5rem;font-size:.8rem;user-select:none}
.annotation-marker:after{content:attr(data-count)}
.annotation-marker:hover,.annotation-marker:focus-visible{background:var(--surface);color:var(--ink)}
.annotation-panel{width:21rem;max-height:min(45vh,22rem);overscroll-behavior:contain}
.annotation-panel a{display:grid;gap:.3rem;padding:.8rem 1rem;text-decoration:none;outline-offset:-3px}
.annotation-panel a+a{border-top:1px solid var(--line)}
.annotation-panel small{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:var(--muted)}
.annotation-panel span{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
#comments button.annotation-quote{display:block;border:0;border-inline-start:2px solid var(--comment-focus);border-radius:0;padding:.4rem .8rem;margin:.65rem 0;text-align:start;max-width:100%;color:var(--ink);background:color-mix(in srgb,var(--ink) 4%,transparent);font-size:.9rem;line-height:1.65;font-weight:400;overflow-wrap:anywhere}
#comments .annotation-dialog{position:fixed;inset:auto;width:min(24rem,100vw - 24px);max-width:100%;color:inherit;font:inherit;container-type:inline-size;overflow:auto;overscroll-behavior:contain;margin:0;padding:0;background:var(--paper);border:0;border-radius:1rem;box-shadow:0 12px 48px #18121324,0 2px 10px #18121312,0 0 0 1px var(--comment-line)}
#comments .annotation-dialog::backdrop{background:transparent}
#comments .annotation-dialog form{border:0;padding: .8rem 1rem 1rem}
#comments .annotation-dialog .comment-heading{display:none}
#comments button[data-dismiss]{min-width:2rem;font-size:1.05rem;margin-right:-.375rem}
#comments button[data-dismiss]:hover{background:var(--surface)}
#comments [data-annotation]{display:flex;align-items:center;gap:.7rem}
#comments [data-annotation] span{border-inline-start:2px solid var(--comment-focus);padding-inline-start:.7rem;color:var(--muted);font-size:.875rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#comments .annotation-dialog textarea{min-height:5rem;height:5.75rem;resize:none}
#comments .annotation-result[role=status]{position:fixed;z-index:8;bottom:2rem;left:50%;transform:translateX(-50%);width:max-content;max-width:92vw;background:var(--ink);color:var(--paper);padding:.65rem 1rem;border-radius:.65rem}
@media(max-width:40rem){
#comments .annotation-dialog{width:100%;border-radius:1rem 1rem 0 0;padding-bottom:env(safe-area-inset-bottom)}
#comments .annotation-dialog::backdrop{background:#16151c1a}
}
#comments button.annotation-quote:before{content:"批注 ↗";font-size:.8rem;color:var(--comment-focus);margin-inline-end:.65rem;white-space:nowrap}
#comments button.annotation-quote:hover{background:color-mix(in srgb,var(--ink) 8%,transparent)}
#comments [role=status],#comments [data-list-status]{margin:0;color:var(--muted);font-size:.875rem}
#comments .portrait{display:grid;place-items:center;width:2.5rem;height:2.5rem;overflow:hidden;border-radius:50%;background:color-mix(in srgb,var(--comment-focus) 9%,var(--paper));border:1px solid var(--comment-line);font-size:1rem;font-weight:500;color:var(--ink)}
#comments .portrait :is(img,svg){display:block;width:100%;height:100%;object-fit:cover}
#comments .portrait-picker{position:relative}
#comments .portrait-picker summary{display:flex;list-style:none;padding:0;border:0}
#comments summary::-webkit-details-marker{display:none}
#comments summary .comment-icon{position:absolute;right:-.2rem;bottom:-.1rem;width:1.1rem;height:1.1rem;background:var(--paper);border-radius:50%;border:1px solid var(--comment-line);stroke-width:2.2}
#comments details[open] summary .comment-icon{transform:rotate(180deg)}
#comments .portrait-picker fieldset{position:absolute;z-index:3;inset:calc(100% + .65rem) auto auto 0;background:var(--paper);color:var(--ink);padding:.85rem;margin:0;border:1px solid var(--comment-line);border-radius:.75rem;box-shadow:0 6px 22px #15151518}
#comments legend,#comments .comment-identity label span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#comments .portraits{display:grid;grid-template-columns:repeat(4,1fr);gap:.9rem}
#comments .portraits label{position:relative;cursor:pointer}
#comments input[type=radio]{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;margin:0}
#comments input:checked+.portrait,#comments .portraits label:hover .portrait{outline:2px solid var(--comment-focus);outline-offset:2px}
#comments input:focus-visible+.portrait{outline:3px dashed var(--ink);outline-offset:3px}
@container (max-width:34rem){
#comments .comment-author{gap:.65rem}
#comments .comment-identity{flex-basis:calc(100% - 3.25rem);gap:.5rem;grid-template-columns:minmax(0,1fr) minmax(10.25rem,1.3fr)}
#comments form{gap:.8rem;padding:1rem}
#comments li{gap:.75rem;padding-block:1.15rem}
#comments .comment-meta time{order:1;width:100%}
#comments .portrait{width:2.25rem;height:2.25rem}
#comments [data-auth]{border:0;padding:0;min-height:1.5rem;margin-left:2.9rem}
#comments button[type=submit]{padding-inline:.9rem}
#comments .comment-identity input{font-size:1rem;padding:.48rem .6rem}
}
@container (max-width:21.5rem){
#comments .comment-identity{grid-template-columns:minmax(0,1fr)}
#comments .comment-author{align-items:flex-start}
#comments .comment-row{gap:.35rem}
#comments .portrait-picker fieldset{padding:.75rem}
}
@container (max-width:18rem){
#comments .portraits{grid-template-columns:repeat(3,1fr)}
#comments form{padding:.75rem}
}
`;
