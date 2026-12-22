function el(tag, cls, ...children) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.append(...children);
  return node;
}
function button(label, click, cls = "", id = "") {
  const node = el("button", cls, label);
  node.type = "button";
  if (id) node.id = id;
  node.onclick = click;
  return node;
}
function select(id, items) {
  const node = el("select");
  node.id = id;
  for (const [value, text] of items) node.add(new Option(text, value));
  node.disabled = !items.length;
  return node;
}
const field = (label, input) => el("label", "field", label, input);
const hex = (v, len = 4) =>
  v == null || v === "" || !Number.isInteger(Number(v))
    ? "—"
    : "0x" + Number(v).toString(16).toUpperCase().padStart(len, "0");
const muted = (...args) => el("p", "muted", ...args);
const title = (text) => el("h3", "", text);
function facts(pairs) {
  const box = el("dl", "facts");
  for (const [k, v] of pairs)
    box.append(
      el(
        "div",
        "",
        el("dt", "", k),
        el("dd", "", v == null || v === "" ? "—" : String(v)),
      ),
    );
  return box;
}
function stamp(value, t) {
  if (value == null || value === "") return "—";
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  if (!Number.isFinite(+date)) return "—";
  return date.toLocaleString(t("zh-CN", "en"), {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}
const css = `
:host{display:contents}*{box-sizing:border-box}[hidden]{display:none!important}
dialog{--shade:color-mix(in srgb,var(--ink) 4%,var(--base));--line:var(--divider-color,#dce4ea);--base:var(--card-background-color,#fff);--ink:var(--primary-text-color,#192f44);--mute:var(--secondary-text-color,#567086);--blue:var(--primary-color,#087fa5);--alert:var(--error-color,#c6333d);--tint:color-mix(in srgb,var(--blue) 9%,var(--base));--paper:var(--base);--muted:var(--mute);
color:var(--ink);background:var(--base);width:min(670px,calc(100vw - 20px));max-width:none;max-height:min(90dvh,830px);border:1px solid var(--line);border-radius:21px;padding:0;box-shadow:0 14px 58px #0a25422b;margin:auto;font:400 14px/1.5 var(--ha-font-family-body,system-ui,sans-serif);font-variant-numeric:tabular-nums;overflow:hidden}
dialog[open]{display:flex;flex-direction:column}dialog::backdrop{background:#122b4259}
header,nav,.row,.actions{display:flex;gap:10px;align-items:center}
header{padding:20px 22px 16px}
header .intro{flex:1;min-width:0}
header :is(svg,img){object-fit:contain;width:49px;height:50px;flex:none;filter:drop-shadow(0 3px 2px #21487518)}
header small{color:var(--mute);font-size:12px}
header h2{font-size:19px;font-weight:650;margin:0;overflow-wrap:anywhere}
header button{font-size:22px;border:0;padding:2px;min-width:38px;color:var(--mute)}
header button:hover{background:var(--shade)}
.restore-choices{gap:0;background:var(--shade);padding:8px 14px;border-radius:12px}
.restore-choices legend{font-weight:600}.restore-choices label{display:flex;align-items:center;gap:10px;min-height:42px;cursor:pointer;overflow-wrap:anywhere}
.restore-choices input{width:18px;height:18px;min-height:0;margin:0;flex:none;accent-color:var(--blue)}
.trend{background:var(--shade);padding:12px;border-radius:12px}.trend svg{display:block;width:100%;max-height:82px;margin:6px 0}nav{flex-wrap:wrap;padding:0 18px;border-bottom:1px solid var(--line);gap:0;flex:none}
nav button{flex:1 1 23%;min-width:0;font-weight:600;color:var(--mute);border-radius:0;border:0;border-bottom:3px solid transparent;min-height:46px;padding:8px 4px}
nav:has(button:nth-child(9)) button{flex-basis:19%;overflow-wrap:anywhere}
nav button[aria-pressed=true]{color:var(--blue);border-bottom-color:currentColor}
main,aside{overflow-y:auto;overscroll-behavior:contain;padding:19px 24px 24px;min-height:0}
section,aside,fieldset,.stack{display:grid;gap:15px;grid-template-columns:minmax(0,1fr);align-items:start}
fieldset,dl,h3,h4,p,pre{margin:0;border:0;padding:0;min-width:0}
button,input,textarea,select{font:inherit;min-width:0;min-height:41px;max-width:100%;border-radius:10px;border:1px solid var(--line);background:var(--base);color:inherit;padding:8px 11px}
button{font-weight:550;cursor:pointer}
button:hover:enabled{background:var(--tint)}
button:disabled,input:disabled,select:disabled{cursor:default;opacity:.5}
button.primary{background:#1767d6;border-color:transparent;color:white}
button.primary:hover:enabled{background:#0a54b9}
button.red{color:var(--alert);border-color:currentColor}
button.remove,button.remove:hover:enabled{background:var(--alert);color:white}
button.ghost{border:0;background:var(--tint);color:var(--blue)}
:focus-visible{outline:2px solid var(--blue);outline-offset:1px}
textarea,select,input{display:block;width:100%;margin-top:5px;color:var(--ink);font-weight:400;font-size:14px}
textarea{resize:vertical;min-height:86px;font-family:monospace}
label{font-weight:550;display:block;font-size:13px;overflow-wrap:anywhere}
h3{font-size:15px;font-weight:650}p,.muted,small,dt,dd,summary,code,strong,b{overflow-wrap:anywhere}
.row{justify-content:space-between;flex-wrap:wrap}
.actions{flex-wrap:wrap;justify-content:flex-end}
.muted,dt{color:var(--mute);font-size:13px}
.facts,.cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 20px}
.facts div{border-bottom:1px solid var(--line);padding-bottom:9px}
dd{margin:4px 0 0;font-weight:550}
.confirm-text{white-space:pre-wrap}
.banner,.summary,pre{padding:14px 16px;border-radius:13px;background:var(--shade);white-space:pre-wrap;overflow-wrap:anywhere}
pre{font:13px/1.6 ui-monospace,monospace;max-height:260px;overflow:auto}
.summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;background:var(--tint)}
.summary small{display:block;color:var(--mute)}
.summary b{font-size:17px}
details{border:1px solid var(--line);border-radius:13px;padding:12px 14px}
summary{cursor:pointer;font-weight:600}
details[open] summary{margin-bottom:12px}
#notice{white-space:pre-wrap;padding:11px 14px;border-radius:10px;background:var(--tint);margin-top:12px}
#notice:empty{display:none}
[role=alert],.warning{color:var(--alert)}
.event{display:flex;align-items:baseline;gap:12px;border-bottom:1px solid var(--line);padding:10px 0}
.event::before{content:"";border-radius:50%;background:var(--blue);width:7px;height:7px;flex:none}
.event div{min-width:0;flex:1}
.event small{color:var(--mute);display:block}
.event time{color:var(--mute);font-size:12px;flex:none}
.action-row{display:grid;align-items:center;grid-template-columns:1fr auto;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--line)}
.action-row:last-child{border:0;padding:0}
.result{border-radius:12px;padding:15px;background:var(--tint);white-space:pre-wrap;word-break:break-word}
.result strong{display:block;font-size:16px;margin-top:4px}
.network{padding:16px;background:var(--shade);border-radius:14px}
.network .root{background:var(--tint);border:1px solid var(--blue);padding:10px 14px;border-radius:12px}
.network .edge{margin-left:16px;border-left:1.5px solid var(--blue);padding:12px 0 0 20px;position:relative}
.network .edge:before{content:"";width:20px;border-bottom:1.5px solid var(--blue);position:absolute;left:0;top:calc(50% + 6px)}
.network .leaf{display:flex;align-items:center;justify-content:space-between;gap:10px;border-radius:10px;border:1px solid var(--line);background:var(--base);padding:9px 12px;flex-wrap:wrap}
.leaf b{font-size:13px}
.leaf small{display:block;color:var(--mute)}
.map{background:var(--shade);border-radius:14px;padding:12px 15px}
.legend{display:flex;align-items:center;gap:8px 16px;flex-wrap:wrap}
.legend small{display:flex;align-items:center;gap:5px;color:var(--mute)}
.legend small:before{content:"";height:9px;width:9px;border-radius:50%;background:var(--role)}
.role0{--role:#e2991c}.role1{--role:#198ad9}.role2{--role:#099b7e}
.viewport{max-height:285px;overflow:auto;margin:8px 0}
.viewport svg{display:block;width:100%;min-width:395px}
.viewport [role=button]{cursor:pointer;color:var(--role)}
.viewport [aria-pressed=true] rect,.viewport [role=button]:hover rect{fill:var(--tint)}
.viewport [aria-pressed=true] rect{stroke:var(--blue)}
@media(max-width:540px){
dialog{border-radius:16px;max-height:95dvh}
header{padding:12px 14px;gap:7px}header h2{font-size:16px}header :is(svg,img){object-fit:contain;width:38px;height:40px}header small{font-size:11px}
nav{padding:0 6px}nav button{font-size:12px;flex-basis:25%;padding-inline:1px;overflow-wrap:anywhere}
nav:has(button:nth-child(9)) button{flex-basis:33%;min-height:38px}
main,aside{padding:15px}section,aside,fieldset{gap:13px}
.facts{gap:10px}.summary{gap:5px;padding:12px}.summary b{font-size:14px}.cols{grid-template-columns:minmax(0,1fr)}
.event{flex-wrap:wrap;gap:6px}.event time{font-size:11px;max-width:84px}
.action-row{grid-template-columns:minmax(0,1fr)}.network{padding:10px}
}
`;
export { el, field, select, button, muted, title, facts, stamp, hex, css };
