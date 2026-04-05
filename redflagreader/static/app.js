// ── STATE ─────────────────────────────────────────────────
let resumeText = "", donutChart = null, currentData = null, buzzTimer = null;

// ── PARTICLES ─────────────────────────────────────────────
(function(){
  const c = document.getElementById("hero-particles");
  if(!c) return;
  c.style.cssText="position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:1";
  const colors=["#ff3b5c","#4d8cff","#a855f7","#00d68f","#ffb020"];
  for(let i=0;i<18;i++){
    const p=document.createElement("div");
    const sz=Math.random()*3+1.5, color=colors[Math.floor(Math.random()*colors.length)];
    p.style.cssText=`position:absolute;border-radius:50%;width:${sz}px;height:${sz}px;background:${color};bottom:0;left:${Math.random()*100}%;box-shadow:0 0 ${sz*3}px ${color};--dur:${Math.random()*8+5}s;--delay:${Math.random()*8}s;--dx:${Math.random()*80-40}px`;
    p.className="particle"; c.appendChild(p);
  }
})();

// ── MODE SWITCHER ─────────────────────────────────────────
document.querySelectorAll(".mode-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".feature-panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`panel-${btn.dataset.mode}`).classList.add("active");
    if(btn.dataset.mode === "history") renderHistory();
  });
});

// ── UPLOAD ────────────────────────────────────────────────
const uploadZone = document.getElementById("upload-zone");
const fileInput  = document.getElementById("resume-file");
const resumeTA   = document.getElementById("resume-text");
const fileStatus = document.getElementById("resume-status");

uploadZone.addEventListener("click", () => fileInput.click());
uploadZone.addEventListener("dragover", e => { e.preventDefault(); uploadZone.classList.add("dragover"); });
uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
uploadZone.addEventListener("drop", e => {
  e.preventDefault(); uploadZone.classList.remove("dragover");
  const f = e.dataTransfer.files[0];
  if(f?.type === "application/pdf") doUpload(f);
});
fileInput.addEventListener("change", () => { if(fileInput.files[0]) doUpload(fileInput.files[0]); });

async function doUpload(file) {
  fileStatus.textContent = `Parsing ${file.name}...`;
  fileStatus.style.color = "var(--text3)";
  const fd = new FormData(); fd.append("resume", file);
  try {
    const res = await fetch("/extract-resume", {method:"POST", body:fd});
    const d   = await res.json();
    if(d.text) {
      resumeText = d.text; resumeTA.value = d.text;
      fileStatus.textContent = `✓ ${file.name} — ${d.text.split(/\s+/).length} words loaded`;
      fileStatus.style.color = "var(--green)";
    } else { fileStatus.textContent = `Error: ${d.error}`; fileStatus.style.color = "var(--red)"; }
  } catch { fileStatus.textContent = "Upload failed."; fileStatus.style.color = "var(--red)"; }
}
resumeTA.addEventListener("input", () => { resumeText = resumeTA.value; });

// ── BUZZWORDS ─────────────────────────────────────────────
const jdTA = document.getElementById("jd-text");
jdTA.addEventListener("input", () => { clearTimeout(buzzTimer); buzzTimer = setTimeout(checkBuzz, 350); });

async function checkBuzz() {
  const text = jdTA.value.trim();
  if(!text) { document.getElementById("bz-count").textContent="0 detected"; document.getElementById("buzz-pills").innerHTML=""; return; }
  try {
    const res  = await fetch("/toxic-check", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text})});
    const d    = await res.json();
    document.getElementById("bz-count").textContent = `${d.count} detected`;
    const pills = document.getElementById("buzz-pills"); pills.innerHTML="";
    (d.found||[]).forEach(p => { const el=document.createElement("span"); el.className="bpill"; el.textContent=p; pills.appendChild(el); });
  } catch {}
}

// ── TABS ──────────────────────────────────────────────────
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-pane").forEach(p => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove("hidden");
  });
});

// ── JD ANALYZE ────────────────────────────────────────────
const analyzeBtn   = document.getElementById("analyze-btn");
const scanningPill = document.getElementById("scanning-pill");
const scanMsg      = document.getElementById("scan-msg");
analyzeBtn.addEventListener("click", runScan);

const MSGS = ["Reading job description...","Hunting red flags...","Checking green signals...","Estimating salary...","Analyzing culture...","Finding ATS keywords...","Finding job matches...","Building interview questions...","Writing verdict..."];

async function runScan() {
  const jd = jdTA.value.trim();
  if(!jd) { jdTA.focus(); return; }
  resetUI();
  analyzeBtn.disabled = true;
  scanningPill.classList.add("visible"); scanningPill.classList.remove("hidden");
  let mi=0; scanMsg.textContent=MSGS[0];
  const ticker = setInterval(() => { mi=Math.min(mi+1,MSGS.length-1); scanMsg.textContent=MSGS[mi]; }, 2000);
  let buffer="";
  try {
    const res = await fetch("/analyze", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({resume:resumeText,jd})});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const reader=res.body.getReader(), decoder=new TextDecoder();
    let done_recv=false;
    while(true) {
      const {done,value}=await reader.read(); if(done) break;
      for(const line of decoder.decode(value,{stream:true}).split("\n")) {
        if(!line.startsWith("data: ")) continue;
        const p=line.slice(6).trim(); if(!p) continue;
        try {
          const obj=JSON.parse(p);
          if(obj.chunk) buffer+=obj.chunk;
          if(obj.error) throw new Error(obj.error);
          if(obj.done) { done_recv=true; finishScan(ticker,buffer); }
        } catch {}
      }
    }
    if(!done_recv && buffer.trim()) finishScan(ticker,buffer);
  } catch(err) {
    clearInterval(ticker); scanningPill.classList.remove("visible");
    analyzeBtn.disabled=false; scanMsg.textContent=`Error: ${err.message}`;
  }
}

function finishScan(ticker, buffer) {
  clearInterval(ticker); scanningPill.classList.remove("visible");
  analyzeBtn.disabled=false;
  renderResults(buffer); refreshTrends();
  document.getElementById("reset-btn").classList.remove("hidden");
}

// ── RENDER RESULTS ────────────────────────────────────────
function renderResults(raw) {
  let data;
  try {
    let c=raw.trim().replace(/^```json\s*/i,"").replace(/^```\s*/i,"").replace(/```\s*$/i,"").trim();
    data=JSON.parse(c);
  } catch(e) { console.error("Parse fail",e,raw.substring(0,300)); return; }
  currentData=data;

  const el=document.getElementById("results");
  el.classList.remove("hidden"); el.classList.add("visible");

  renderVerdict(data);
  renderDonut(data.overall_score||0);
  renderSalary(data.salary);
  renderRisk(data.risk_breakdown);
  renderATS(data.ats_keywords, !!resumeText);
  renderDNA(data.culture_dna);
  renderFlags("job-red",  data.job_flags?.red  ||[], "r");
  renderFlags("job-green",data.job_flags?.green||[], "g");

  const hasMatch = resumeText && ((data.match_flags?.red?.length>0)||(data.match_flags?.green?.length>0));
  if(hasMatch) {
    document.getElementById("match-tab").classList.remove("hidden");
    renderFlags("match-red",  data.match_flags?.red  ||[], "r");
    renderFlags("match-green",data.match_flags?.green||[], "g");
    if(data.match_score!=null) renderMatch(data.match_score);
  } else { document.getElementById("match-tab").classList.add("hidden"); }

  renderMatches(data.job_matches||[], !resumeText);
  renderQuestions(data.interview_questions||[]);

  document.getElementById("meta-industry").textContent = data.industry||"—";
  document.getElementById("meta-role").textContent     = data.role_title||"—";
  const bc=document.getElementById("buzz-pills").children.length;
  document.getElementById("meta-toxic").textContent    = bc>0?`${bc} found`:"None";

  // Save to history
  saveToHistory({
    role:      data.role_title||"Unknown Role",
    industry:  data.industry||"Unknown",
    score:     data.overall_score||0,
    verdict:   data.verdict||"—",
    jd_snippet: jdTA.value.substring(0,80)+"...",
    ts:        new Date().toISOString()
  });

  setTimeout(()=>{ document.getElementById("results").scrollIntoView({behavior:"smooth",block:"start"}); }, 150);
}

function renderVerdict(d) {
  const b=document.getElementById("verdict-banner");
  document.getElementById("verdict-text").textContent   = d.verdict||"—";
  document.getElementById("verdict-reason").textContent = d.verdict_reason||"";
  b.classList.remove("v-apply","v-caution");
  if(d.verdict==="Apply") b.classList.add("v-apply");
  else if(d.verdict==="Proceed with Caution") b.classList.add("v-caution");
}

function renderDonut(score) {
  document.getElementById("donut-num").textContent=score;
  const ctx=document.getElementById("donut-chart").getContext("2d");
  if(donutChart) donutChart.destroy();
  const mc=score<35?"#00d68f":score<65?"#ffb020":"#ff3b5c";
  const bc=score<35?"rgba(0,214,143,0.1)":score<65?"rgba(255,176,32,0.1)":"rgba(255,59,92,0.1)";
  donutChart=new Chart(ctx,{type:"doughnut",data:{datasets:[{data:[score,100-score],backgroundColor:[mc,bc],borderWidth:0,borderRadius:[6,0]}]},options:{responsive:false,cutout:"72%",animation:{duration:1200,easing:"easeInOutQuart"},plugins:{legend:{display:false},tooltip:{enabled:false}}}});
  const chip=document.getElementById("score-chip");
  chip.classList.remove("safe","medium");
  if(score<35){chip.textContent="Low Risk";chip.classList.add("safe");}
  else if(score<65){chip.textContent="Medium Risk";chip.classList.add("medium");}
  else chip.textContent="High Risk";
}

function renderSalary(s) {
  if(!s) return;
  const fmt=n=>n?"$"+Number(n).toLocaleString():"—";
  document.getElementById("salary-big").textContent    = `${fmt(s.low)} – ${fmt(s.high)}`;
  document.getElementById("salary-stated").textContent = s.stated?`Stated: ${s.stated}`:"No salary stated in posting";
  document.getElementById("salary-note").textContent   = s.market_note||"";
}

function renderMatch(score) {
  document.getElementById("match-section").classList.remove("hidden");
  document.getElementById("match-pct").textContent=`${score}% match`;
  setTimeout(()=>{ document.getElementById("match-fill").style.width=`${score}%`; },200);
}

function renderRisk(breakdown) {
  if(!breakdown) return;
  const c=document.getElementById("risk-rows"); c.innerHTML="";
  const labels={culture:"Culture",compensation:"Compensation",workload:"Workload",clarity:"Clarity",growth:"Growth"};
  Object.entries(breakdown).forEach(([key,val])=>{
    const score=typeof val==="object"?(val.score||0):Number(val);
    const label=typeof val==="object"?(val.label||""):"";
    const pct=Math.min(100,Math.max(0,score));
    const barC=pct<35?"#00d68f":pct<55?"#4ade80":pct<70?"#ffb020":"#ff3b5c";
    const chipC=pct<35?"rl-great":pct<50?"rl-good":pct<65?"rl-neutral":pct<80?"rl-concern":"rl-poor";
    const row=document.createElement("div"); row.className="risk-row";
    row.innerHTML=`<div class="risk-name">${labels[key]||key}</div><div class="risk-bar-wrap"><div class="risk-bar-fill" style="background:${barC}" data-pct="${pct}"></div></div><span class="rlabel ${chipC}">${label||scoreLbl(pct)}</span>`;
    c.appendChild(row);
    requestAnimationFrame(()=>{ setTimeout(()=>{ row.querySelector(".risk-bar-fill").style.width=`${pct}%`; },80); });
  });
}

function scoreLbl(s){return s<25?"Excellent":s<45?"Good":s<60?"Neutral":s<75?"Concerning":s<90?"Poor":"Toxic";}

// ── ATS KEYWORD GAP ───────────────────────────────────────
function renderATS(ats, hasResume) {
  if(!ats) return;
  const score=ats.score||0;
  const num=document.getElementById("ats-score-num");
  const bar=document.getElementById("ats-bar");
  const label=document.getElementById("ats-score-label");
  const tip=document.getElementById("ats-tip");
  const sub=document.getElementById("ats-sub");

  num.textContent=`${score}%`;
  const color=score>=70?"#00d68f":score>=45?"#ffb020":"#ff3b5c";
  num.style.color=color;
  bar.style.background=`linear-gradient(90deg,${color},${color}88)`;
  bar.style.boxShadow=`0 0 10px ${color}55`;
  setTimeout(()=>{ bar.style.width=`${score}%`; bar.style.transition="width 1.4s cubic-bezier(0.22,1,0.36,1)"; },100);

  label.textContent = hasResume ? "Your resume vs this JD's ATS requirements" : "Top keywords from this job description";
  sub.textContent   = hasResume ? "Keywords your resume needs to pass ATS filters" : "Add these keywords to your resume to improve ATS match";
  tip.textContent   = ats.tip || "";

  const presentEl=document.getElementById("ats-present"); presentEl.innerHTML="";
  const missingEl=document.getElementById("ats-missing"); missingEl.innerHTML="";

  (ats.present||[]).forEach(kw => {
    const t=document.createElement("span"); t.className="kw kw-p"; t.textContent=kw; presentEl.appendChild(t);
  });
  (ats.missing||[]).forEach(kw => {
    const t=document.createElement("span"); t.className="kw kw-m"; t.textContent=kw; missingEl.appendChild(t);
  });

  if(!ats.present?.length) presentEl.innerHTML=`<span style="font-size:0.75rem;color:var(--text3);font-style:italic">Upload resume to see matches</span>`;
}

function renderDNA(dna) {
  if(!dna) return;
  const g=document.getElementById("dna-grid"); g.innerHTML="";
  const lbls={autonomy:"Autonomy",collaboration:"Collaboration",pace:"Pace",hierarchy:"Hierarchy",transparency:"Transparency"};
  Object.entries(dna).forEach(([key,val])=>{
    const pct=Math.min(100,Math.max(0,Number(val)||0));
    const color=pct>70?"#ff3b5c":pct>45?"#ffb020":"#00d68f";
    const item=document.createElement("div"); item.className="dna-item";
    item.innerHTML=`<div class="dna-top"><span class="dna-name">${lbls[key]||key}</span><span class="dna-score">${pct}</span></div><div class="dna-bw"><div class="dna-bf" style="background:${color}" data-pct="${pct}"></div></div>`;
    g.appendChild(item);
    requestAnimationFrame(()=>{ setTimeout(()=>{ item.querySelector(".dna-bf").style.width=`${pct}%`; },100); });
  });
}

function renderFlags(id, flags, type) {
  const el=document.getElementById(id); el.innerHTML="";
  if(!flags.length) { el.innerHTML=`<div class="fempty">None detected</div>`; return; }
  flags.forEach((flag,i)=>{
    const item=document.createElement("div"); item.className=`fitem fi-${type}`; item.style.animationDelay=`${i*60}ms`;
    let conf="";
    if(flag.confidence){
      const cls=flag.confidence==="high"?"ch":flag.confidence==="medium"?"cm":type==="g"?"cg":"cl";
      conf=`<span class="fconf ${cls}">${flag.confidence} confidence</span>`;
    }
    item.innerHTML=`<div class="fitem-t">${esc(flag.flag||"")}</div><div class="fitem-d">${esc(flag.detail||"")}</div>${conf}`;
    el.appendChild(item);
  });
}

function renderMatches(matches, noResume) {
  document.getElementById("matches-sub").textContent = noResume?"Based on skills required in this job description":"Based on your resume and this job description";
  const g=document.getElementById("matches-grid"); g.innerHTML="";
  if(!matches.length){g.innerHTML=`<div class="fempty" style="grid-column:1/-1">No matches generated.</div>`;return;}
  matches.forEach((m,i)=>{
    const card=document.createElement("div"); card.className="mcard"; card.style.animationDelay=`${i*60}ms`;
    const tq=encodeURIComponent(m.title||"");
    card.innerHTML=`
      <div class="mcard-top"><div class="mtitle">${esc(m.title||"")}</div><div class="mfit">${m.fit_score||"—"}% fit</div></div>
      <div class="mwhy">${esc(m.why||"")}</div>
      <div class="msal">${esc(m.salary_range||"")}</div>
      <div class="mlinks">
        <a class="mlink mlink-li" href="https://www.linkedin.com/jobs/search/?keywords=${tq}" target="_blank" rel="noopener">LinkedIn</a>
        <a class="mlink mlink-in" href="https://www.indeed.com/jobs?q=${tq}" target="_blank" rel="noopener">Indeed</a>
      </div>`;
    g.appendChild(card);
  });
}

function renderQuestions(questions) {
  const g=document.getElementById("questions-grid"); g.innerHTML="";
  questions.forEach((q,i)=>{
    const text=typeof q==="string"?q:(q.question||""), why=typeof q==="object"?(q.why||""):"";
    const item=document.createElement("div"); item.className="qitem"; item.style.animationDelay=`${i*80}ms`;
    item.innerHTML=`<div class="qitem-t">${esc(text)}</div>${why?`<div class="qitem-w">↳ ${esc(why)}</div>`:""}`;
    g.appendChild(item);
  });
}

// ── OFFER LETTER SCANNER ──────────────────────────────────
const offerBtn      = document.getElementById("offer-btn");
const offerScanning = document.getElementById("offer-scanning");
const offerMsg      = document.getElementById("offer-msg");

offerBtn.addEventListener("click", runOfferScan);

const OFFER_MSGS = ["Reading offer letter...","Scanning for legal traps...","Checking compensation...","Looking for non-competes...","Analyzing clauses...","Building negotiation points..."];

async function runOfferScan() {
  const offer = document.getElementById("offer-text").value.trim();
  if(!offer) { document.getElementById("offer-text").focus(); return; }

  document.getElementById("offer-results").classList.add("hidden");
  offerBtn.disabled=true;
  offerScanning.classList.add("visible"); offerScanning.classList.remove("hidden");
  let mi=0; offerMsg.textContent=OFFER_MSGS[0];
  const ticker=setInterval(()=>{ mi=Math.min(mi+1,OFFER_MSGS.length-1); offerMsg.textContent=OFFER_MSGS[mi]; },1800);

  let buffer="";
  try {
    const res=await fetch("/scan-offer",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({offer})});
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const reader=res.body.getReader(), decoder=new TextDecoder();
    let done_recv=false;
    while(true){
      const{done,value}=await reader.read(); if(done) break;
      for(const line of decoder.decode(value,{stream:true}).split("\n")){
        if(!line.startsWith("data: ")) continue;
        const p=line.slice(6).trim(); if(!p) continue;
        try{
          const obj=JSON.parse(p);
          if(obj.chunk) buffer+=obj.chunk;
          if(obj.error) throw new Error(obj.error);
          if(obj.done){ done_recv=true; finishOffer(ticker,buffer); }
        }catch{}
      }
    }
    if(!done_recv&&buffer.trim()) finishOffer(ticker,buffer);
  }catch(err){
    clearInterval(ticker); offerScanning.classList.remove("visible");
    offerBtn.disabled=false; offerMsg.textContent=`Error: ${err.message}`;
  }
}

function finishOffer(ticker, buffer) {
  clearInterval(ticker); offerScanning.classList.remove("visible"); offerBtn.disabled=false;
  let data;
  try {
    let c=buffer.trim().replace(/^```json\s*/i,"").replace(/^```\s*/i,"").replace(/```\s*$/i,"").trim();
    data=JSON.parse(c);
  } catch(e){ console.error("Offer parse fail",e); return; }

  const results=document.getElementById("offer-results");
  results.classList.remove("hidden");

  // Verdict
  const banner=document.getElementById("offer-verdict-banner");
  document.getElementById("offer-verdict-text").textContent   = data.verdict||"—";
  document.getElementById("offer-verdict-reason").textContent = data.verdict_reason||"";
  document.getElementById("offer-risk").textContent           = `${data.overall_risk||0}/100`;
  document.getElementById("offer-flags-count").textContent    = `${data.red_flags?.length||0} found`;
  banner.classList.remove("v-apply","v-caution");
  if(data.verdict==="Sign") banner.classList.add("v-apply");
  else if(data.verdict==="Review Carefully") banner.classList.add("v-caution");

  // Flags
  const rFn=(id,flags,type)=>{
    const el=document.getElementById(id); el.innerHTML="";
    if(!flags?.length){el.innerHTML=`<div class="fempty">None found</div>`;return;}
    flags.forEach((f,i)=>{
      const item=document.createElement("div"); item.className=`fitem fi-${type}`; item.style.animationDelay=`${i*60}ms`;
      let sev="";
      if(f.severity){ const sc=f.severity==="critical"?"ch":f.severity==="high"?"cm":"cl"; sev=`<span class="fconf ${sc}">${f.severity}</span>`; }
      item.innerHTML=`<div class="fitem-t">${esc(f.flag||"")}</div><div class="fitem-d">${esc(f.detail||"")}</div>${sev}`;
      el.appendChild(item);
    });
  };
  rFn("offer-red",  data.red_flags,  "r");
  rFn("offer-green",data.green_flags,"g");

  // Clauses
  const cg=document.getElementById("clause-grid"); cg.innerHTML="";
  const clauseLabels={non_compete:"Non-Compete",ip_assignment:"IP Assignment",at_will:"At-Will Employment",arbitration:"Arbitration Clause",clawback:"Clawback Provision",non_disparagement:"Non-Disparagement"};
  if(data.clauses_found) {
    Object.entries(data.clauses_found).forEach(([key,val])=>{
      const item=document.createElement("div"); item.className="clause-item";
      const dotCls=val.present?"present-y":"present-n";
      const status=val.present?"⚠ Found":"✓ Not Found";
      item.innerHTML=`<div class="clause-dot ${dotCls}"></div><div><div class="clause-name">${clauseLabels[key]||key} — <span style="font-size:0.7rem;font-weight:500;color:${val.present?"var(--red2)":"var(--green2)"}">${status}</span></div><div class="clause-detail">${esc(val.detail||"No specific language detected.")}</div></div>`;
      cg.appendChild(item);
    });
  }

  // Negotiation + questions
  const nl=document.getElementById("nego-list"); nl.innerHTML="";
  (data.negotiation_points||[]).forEach(pt=>{ const d=document.createElement("div"); d.className="nego-item"; d.textContent=pt; nl.appendChild(d); });
  const ql=document.getElementById("hr-questions"); ql.innerHTML="";
  (data.questions_to_ask||[]).forEach(q=>{ const d=document.createElement("div"); d.className="nego-item"; d.textContent=q; ql.appendChild(d); });

  setTimeout(()=>{ results.scrollIntoView({behavior:"smooth",block:"start"}); },150);
}

// ── SCAN HISTORY ──────────────────────────────────────────
function saveToHistory(entry) {
  try {
    let h=JSON.parse(localStorage.getItem("jf_history")||"[]");
    h.unshift(entry); h=h.slice(0,20);
    localStorage.setItem("jf_history",JSON.stringify(h));
  } catch {}
}

function renderHistory() {
  const grid=document.getElementById("history-grid");
  const countEl=document.getElementById("history-count");
  let h=[];
  try { h=JSON.parse(localStorage.getItem("jf_history")||"[]"); } catch {}

  countEl.textContent=`${h.length} scan${h.length!==1?"s":""}`;

  if(!h.length) {
    grid.innerHTML=`<div class="history-empty" style="grid-column:1/-1">No scans yet. Run your first scan to see it here.</div>`;
    return;
  }

  grid.innerHTML="";
  h.forEach((entry,i)=>{
    const card=document.createElement("div"); card.className="hcard"; card.style.animationDelay=`${i*50}ms`;
    const scoreCls=entry.score<35?"hs-low":entry.score<65?"hs-med":"hs-hi";
    const vCls=entry.verdict==="Apply"?"hv-apply":entry.verdict==="Skip"?"hv-skip":"hv-caution";
    const date=new Date(entry.ts).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
    card.innerHTML=`
      <div class="hcard-top">
        <div class="hcard-role">${esc(entry.role)}</div>
        <div class="hcard-score ${scoreCls}">${entry.score}/100</div>
      </div>
      <div class="hcard-meta">${esc(entry.industry)}</div>
      <div class="hcard-verdict ${vCls}">${esc(entry.verdict)}</div>
      <div class="hcard-date">${date}</div>`;
    grid.appendChild(card);
  });
}

// ── SHARE ─────────────────────────────────────────────────
document.getElementById("share-btn").addEventListener("click", ()=>{
  if(!currentData) return;
  const d=currentData, sal=d.salary||{}, fmt=n=>n?"$"+Number(n).toLocaleString():"—";
  const ms=(d.job_matches||[]).slice(0,3).map(m=>`  • ${m.title} (${m.fit_score}% fit, ${m.salary_range})`).join("\n");
  const ats=d.ats_keywords;
  const card=[
    "🚩 JobFlagger — Career Intelligence","",
    `Role: ${d.role_title||"Unknown"} | Industry: ${d.industry||"Unknown"}`,
    `Risk Score: ${d.overall_score}/100 | Verdict: ${d.verdict}`,
    `"${d.verdict_reason}"`,"",
    `🚩 Red Flags (${d.job_flags?.red?.length||0}): ${(d.job_flags?.red||[]).map(f=>f.flag).join(", ")}`,
    `✅ Green Flags (${d.job_flags?.green?.length||0}): ${(d.job_flags?.green||[]).map(f=>f.flag).join(", ")}`,
    `💰 Est. Salary: ${fmt(sal.low)} – ${fmt(sal.high)}`,
    ats?`📊 ATS Match: ${ats.score}% | Missing: ${(ats.missing||[]).slice(0,4).join(", ")}`:"",
    ms?`\n💼 Top Matches:\n${ms}`:"","",
    "via jobflagger.com — free, no login, no tracking"
  ].filter(Boolean).join("\n");
  navigator.clipboard.writeText(card).then(()=>{
    const ok=document.getElementById("share-ok"); ok.classList.add("visible");
    setTimeout(()=>ok.classList.remove("visible"),2500);
  });
});

// ── RESET ─────────────────────────────────────────────────
document.getElementById("reset-btn").addEventListener("click",fullReset);
document.getElementById("reset-btn-bottom").addEventListener("click",fullReset);

function fullReset() {
  jdTA.value=""; resumeTA.value="";
  document.getElementById("resume-status").textContent="";
  document.getElementById("bz-count").textContent="0 detected";
  document.getElementById("buzz-pills").innerHTML="";
  resumeText=""; resetUI();
  document.getElementById("reset-btn").classList.add("hidden");
  document.querySelector(".input-section").scrollIntoView({behavior:"smooth",block:"start"});
}

async function refreshTrends() {
  try {
    const d=await(await fetch("/trends")).json();
    document.getElementById("t-total").textContent=d.total_analyses;
    document.getElementById("t-avg").textContent=d.avg_score;
    document.getElementById("t-toxic").textContent=d.avg_toxic;
  } catch {}
}

function resetUI() {
  const el=document.getElementById("results"); el.classList.add("hidden"); el.classList.remove("visible");
  ["job-red","job-green","match-red","match-green","questions-grid","dna-grid","risk-rows","matches-grid","ats-present","ats-missing"].forEach(id=>{
    const e=document.getElementById(id); if(e) e.innerHTML="";
  });
  document.getElementById("donut-num").textContent="—";
  document.getElementById("verdict-text").textContent="—";
  document.getElementById("verdict-reason").textContent="";
  document.getElementById("verdict-banner").classList.remove("v-apply","v-caution");
  document.getElementById("salary-big").textContent="—";
  document.getElementById("salary-stated").textContent="";
  document.getElementById("salary-note").textContent="";
  document.getElementById("meta-industry").textContent="—";
  document.getElementById("meta-role").textContent="—";
  document.getElementById("meta-toxic").textContent="—";
  document.getElementById("score-chip").textContent="—";
  document.getElementById("score-chip").classList.remove("safe","medium");
  document.getElementById("match-section").classList.add("hidden");
  document.getElementById("match-fill").style.width="0%";
  document.getElementById("ats-score-num").textContent="—";
  document.getElementById("ats-bar").style.width="0%";
  document.getElementById("ats-tip").textContent="";
  if(donutChart){donutChart.destroy();donutChart=null;} currentData=null;
}

function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}