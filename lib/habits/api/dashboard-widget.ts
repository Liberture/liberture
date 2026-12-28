import { translations, type Locale } from "@/lib/translations"
import { WIDGET_MIME_TYPE } from "./mcp-widget"

export const DASHBOARD_WIDGET_URI = "ui://widget/liberture-dashboard-v1.html"
export const dashboardResource = {
  uri: DASHBOARD_WIDGET_URI,
  name: "liberture-dashboard",
  title: "Liberture dashboard",
  description: "Daily dashboard check-ins for the user's selected habits and Balance plans.",
  mimeType: WIDGET_MIME_TYPE,
  _meta: {
    "openai/widgetDescription": "The user's up to six daily widgets. Offer to guide a check-in or rearrange their widgets. Avoid repeating the cards.",
    "openai/widgetPrefersBorder": true,
    "openai/widgetCSP": { connect_domains: [], resource_domains: [] },
  },
}

function labels(locale: Locale) {
  const { dashboard, habitTracker, balance, common } = translations[locale].habits.app
  return {
    ...dashboard, title: habitTracker.layouts.dashboard, answers: balance.answers,
    none: balance.none, save: common.save, edit: balance.editEntry,
  }
}

// A static, account-independent template. All private data comes from the scoped tool output.
// Use the same ChatGPT bridge as the catalog. No network, credentials or user-supplied markup.
export function dashboardWidgetHtml() {
  const copy = JSON.stringify({ en: labels("en"), es: labels("es") }).replace(/</g, "\\u003c")
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;--card:#f6f7f9;--line:#dddfe3;--soft:#60656f;--ink:#16191e;--blue:#235cd4;--green:#12834e;--orange:#ac5018;--aqua:#08727c}
.dark{--card:#12171e;--line:#29313b;--soft:#a5adba;--ink:#e9eef4;--blue:#87acff;--green:#60d597;--orange:#ffab72;--aqua:#41d1d9}
*{box-sizing:border-box}body{margin:0;padding:14px;color:var(--ink);font:14px/1.38 system-ui,sans-serif}
header,.actions,.label{display:flex;gap:6px;align-items:center}header,.label{justify-content:space-between}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(225px,100%),1fr));gap:10px;margin-top:12px}
article{display:flex;flex-direction:column;gap:5px;min-width:0;border:1px solid var(--line);border-radius:16px;background:var(--card);padding:14px;--accent:var(--blue)}
.without{--accent:var(--green)}.reduce{--accent:var(--orange)}.replace{--accent:var(--aqua)}
b{font-size:17px}small,.label{color:var(--soft);font-size:12px}.label{color:var(--accent);font-weight:600;margin-bottom:4px}
b,small,button{overflow-wrap:anywhere}.actions{padding-top:9px;margin-top:auto;flex-wrap:wrap}
button,input{font:inherit;color:inherit;border-radius:9px;border:1px solid var(--line);padding:7px 9px;background:transparent;min-width:0;min-height:36px;flex:1}
button{flex:1 0 auto;max-width:100%;cursor:pointer;font-size:13px;font-weight:550}button:disabled{opacity:.6;cursor:default}
button:hover,button[aria-pressed=true]{background:color-mix(in srgb,var(--accent,var(--blue)) 15%,transparent);border-color:var(--accent,var(--blue))}
header button{flex:0 0 auto}input{width:6em}#status:empty{display:none}#status{padding-top:12px}
</style></head><body><header></header><main></main><div id="status" role="status"></div>
<script>
(function(){
  const messages=${copy};
  const header=document.querySelector('header'),main=document.querySelector('main'),status=document.querySelector('#status');
  let data,busy=false,failed=false;
  function el(tag,text,cls){
    const node=document.createElement(tag);
    if(text!=null) node.textContent=text;
    if(cls) node.className=cls;
    return node;
  }
  function button(label,fn,pressed){
    const node=el('button',label);
    node.type='button'; node.onclick=fn;
    if(pressed!==undefined)node.setAttribute('aria-pressed',String(pressed));
    return node;
  }
  async function run(answer){
    if(busy)return;
    busy=true;
    document.querySelectorAll('button,input').forEach(n=>n.disabled=true);
    const args={date:data.date};
    if(data.timeZone)args.timeZone=data.timeZone;
    try{
      if(answer){
        const result=await window.openai.callTool('check_in_widget',{...args,...answer});
        if(!result?.structuredContent || result.isError || result.structuredContent.ok===false || result.structuredContent.error)throw Error();
      }
      const fresh=await window.openai.callTool('get_dashboard',args);
      if(!Array.isArray(fresh?.structuredContent?.slots))throw Error();
      data=fresh.structuredContent;failed=false;
    }catch{failed=true}
    finally{busy=false;render()}
  }
  function render(){
    if(!Array.isArray(data?.slots)||busy)return;
    const t=messages[data.locale]||messages.en;
    const canCall=typeof window.openai?.callTool==='function';
    document.documentElement.lang=data.locale;
    document.documentElement.className=window.openai?.theme==='dark'?'dark':'';
    const title=el('div');
    title.append(el('b',t.title+' · '+data.date),el('br'),el('small',data.say));
    header.replaceChildren(title);
    if(canCall)header.append(button(t.refresh,()=>run()));
    main.replaceChildren();
    status.textContent=failed?t.saveError:!data.slots.length?t.inApp:'';
    for(const slot of data.slots.slice(0,6)){
      const {position,kind,id}=slot;
      const card=el('article',null,kind),line=el('div',null,'label'),actions=el('div',null,'actions');
      line.append(el('span',position+' · '+slot.label),el('span',slot.checkedIn?'✓':''));
      card.append(line,el('b',slot.title),el('small',slot.detail));
      if(slot.progress)card.append(el('small',slot.progress));
      if(slot.next)card.append(el('small',slot.next));
      card.append(actions);main.append(card);
      if(!slot.available)continue;
      const send=patch=>run({position,id,kind,...patch});
      if(!slot.due){actions.append(el('small',t.off));continue}
      if(failed||!data.canLog||!canCall){
        actions.append(el('small',slot.total||t.answers[slot.outcome]||(slot.checkedIn?t.done:t.pending)));continue
      }
      if(kind==='replace'){
        card.insertBefore(el('small',t.ask),actions);
        for(const key of ['yes','no','unneeded']){
          actions.append(button(t.answers[key],()=>send({swap:key,replacement:slot.replacement}),slot.outcome===key));
        }
      }else if(kind==='habit'&&slot.input==='check'){
        actions.append(button(slot.checkedIn?'✓ '+t.done:t.complete,()=>send({completed:!slot.checkedIn}),slot.checkedIn));
      }else{
        const numeric=kind==='habit';
        const fields=slot.fields?.filter(f=>f.type==='number')||[];
        if(numeric&&(slot.input!=='value'||fields.length!==1)){
          actions.append(el('small',t.useApp));continue;
        }
        const unit=numeric?fields[0].unit:slot.unit;
        const edit=()=>{
          const input=el('input');
          input.type='number';input.step=numeric?'any':'0.01';input.required=true;
          if(!numeric){input.min='0';input.max='999999';input.value=slot.amount??''}
          input.setAttribute('aria-label',slot.name+' · '+(unit||fields[0]?.label||t.amount));
          actions.replaceChildren(input,el('small',unit||fields[0]?.label),button(t.save,()=>{
            if(input.reportValidity())send(numeric?{value:input.valueAsNumber,unit}:{amount:input.valueAsNumber,unit});
          }));input.focus();
        };
        if(!numeric&&!slot.checkedIn)actions.append(button(t.none,()=>send({amount:0,unit})));
        actions.append(button(numeric?t.addValue.replace('{unit}',()=>unit||fields[0].label):slot.total?slot.total+' · '+t.edit:t.amount,edit));
      }
    }
  }
  window.addEventListener('openai:set_globals',e=>{
    if(e.detail?.globals?.toolOutput?.slots){data=e.detail.globals.toolOutput;failed=false}
    render();
  });
  data=window.openai?.toolOutput;render();
})();
</script></body></html>`
}
