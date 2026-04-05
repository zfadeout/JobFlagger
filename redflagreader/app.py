from flask import Flask, render_template, request, Response, jsonify
import anthropic
import pdfplumber
import json
import sqlite3
import hashlib
import os
import io
from datetime import datetime

app = Flask(__name__)
client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))

TOXIC_PHRASES = [
    "rockstar","ninja","wizard","guru","superstar","10x","unicorn","superhero","jedi","evangelist","champion",
    "wear many hats","wear multiple hats","hit the ground running","fast-paced","fast paced","hustle","grind",
    "go above and beyond","do whatever it takes","work hard play hard","always on","24/7","nights and weekends",
    "high pressure","high-pressure","fast moving","fast-moving","move fast","move quickly","demanding environment",
    "startup hours","around the clock","like a family","we are family","family environment","like family",
    "startup mentality","startup culture","entrepreneurial spirit","scrappy","roll up your sleeves",
    "competitive salary","competitive compensation","competitive pay","competitive benefits",
    "commensurate with experience","salary commensurate","market rate","based on experience","doe",
    "unlimited pto","unlimited vacation","flexible pto","self-starter","self starter","go-getter",
    "thought leader","disruptive","synergy","bandwidth","leverage","circle back","deep dive","move the needle",
    "bleeding edge","best of breed","world class","world-class","cutting edge","cutting-edge",
    "game changer","game-changer","innovative","passionate","driven","motivated","dynamic","results-driven",
    "results oriented","detail-oriented","strong communicator","excellent communication skills",
    "multitask","juggle multiple","team player","people person","other duties as assigned",
    "other duties as needed","must be comfortable with ambiguity","ambiguous environment","jack of all",
]

def count_toxic(text):
    t = text.lower()
    return [p for p in TOXIC_PHRASES if p in t]

def init_db():
    conn = sqlite3.connect("trends.db")
    c = conn.cursor()
    c.execute("""CREATE TABLE IF NOT EXISTS analyses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        jd_hash TEXT, red_flag_count INTEGER, green_flag_count INTEGER,
        match_red_count INTEGER, match_green_count INTEGER,
        overall_score INTEGER, industry TEXT, verdict TEXT,
        toxic_count INTEGER, salary_low INTEGER, salary_high INTEGER,
        created_at TEXT
    )""")
    conn.commit()
    conn.close()

init_db()

def save_analysis(data):
    try:
        conn = sqlite3.connect("trends.db")
        c = conn.cursor()
        salary = data.get("salary",{}) or {}
        c.execute("""INSERT INTO analyses
            (jd_hash,red_flag_count,green_flag_count,match_red_count,match_green_count,
             overall_score,industry,verdict,toxic_count,salary_low,salary_high,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""", (
            hashlib.md5(data.get("jd","").encode()).hexdigest(),
            data.get("red_flag_count",0), data.get("green_flag_count",0),
            data.get("match_red_count",0), data.get("match_green_count",0),
            data.get("overall_score",50), data.get("industry","Unknown"),
            data.get("verdict",""), data.get("toxic_count",0),
            salary.get("low",0) if isinstance(salary,dict) else 0,
            salary.get("high",0) if isinstance(salary,dict) else 0,
            datetime.utcnow().isoformat()
        ))
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"DB error: {e}")

def get_trends():
    try:
        conn = sqlite3.connect("trends.db")
        c = conn.cursor()
        c.execute("SELECT COUNT(*) FROM analyses")
        total = c.fetchone()[0]
        c.execute("SELECT AVG(overall_score) FROM analyses")
        avg_score = c.fetchone()[0] or 0
        c.execute("SELECT AVG(red_flag_count) FROM analyses")
        avg_red = c.fetchone()[0] or 0
        c.execute("SELECT AVG(toxic_count) FROM analyses")
        avg_toxic = c.fetchone()[0] or 0
        conn.close()
        return {"total_analyses":total,"avg_score":round(avg_score,1),
                "avg_red_flags":round(avg_red,1),"avg_toxic":round(avg_toxic,1)}
    except:
        return {"total_analyses":0,"avg_score":0,"avg_red_flags":0,"avg_toxic":0}

@app.route("/")
def index():
    return render_template("index.html", trends=get_trends())

@app.route("/trends")
def trends():
    return jsonify(get_trends())

@app.route("/toxic-check", methods=["POST"])
def toxic_check():
    text = request.json.get("text","")
    found = count_toxic(text)
    return jsonify({"found":found,"count":len(found)})

@app.route("/extract-resume", methods=["POST"])
def extract_resume():
    if "resume" not in request.files:
        return jsonify({"error":"No file uploaded"}), 400
    file = request.files["resume"]
    if file.filename == "":
        return jsonify({"error":"No file selected"}), 400
    try:
        file_bytes = file.read()
        text = ""
        with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
            for page in pdf.pages:
                text += (page.extract_text() or "") + "\n"
        return jsonify({"text":text.strip()})
    except Exception as e:
        return jsonify({"error":str(e)}), 500

@app.route("/analyze", methods=["POST"])
def analyze():
    data = request.json
    resume_text = data.get("resume","").strip()
    jd_text = data.get("jd","").strip()
    if not jd_text:
        return jsonify({"error":"Job description is required"}), 400
    has_resume = bool(resume_text)
    toxic = count_toxic(jd_text)

    system_prompt = """You are JobFlagger, a career intelligence engine. Analyze job descriptions and resumes with honest, sharp insight.

CRITICAL: Respond ONLY with a single valid JSON object. No markdown, no backticks, no explanation. Raw JSON only.

Required JSON structure:
{
  "industry": "string",
  "role_title": "string",
  "overall_score": number 0-100,
  "salary": {"low": number, "high": number, "stated": "string or null", "market_note": "string"},
  "job_flags": {
    "red": [{"flag": "string", "detail": "string", "confidence": "high|medium|low"}],
    "green": [{"flag": "string", "detail": "string", "confidence": "high|medium|low"}]
  },
  "risk_breakdown": {
    "culture":      {"score": number 0-100, "label": "string"},
    "compensation": {"score": number 0-100, "label": "string"},
    "workload":     {"score": number 0-100, "label": "string"},
    "clarity":      {"score": number 0-100, "label": "string"},
    "growth":       {"score": number 0-100, "label": "string"}
  },
  "culture_dna": {"autonomy": number, "collaboration": number, "pace": number, "hierarchy": number, "transparency": number},
  "match_flags": {
    "red": [{"flag": "string", "detail": "string"}],
    "green": [{"flag": "string", "detail": "string"}]
  },
  "match_score": number or null,
  "ats_keywords": {
    "present": ["keyword1", "keyword2"],
    "missing": ["keyword3", "keyword4"],
    "score": number 0-100,
    "tip": "string (one actionable sentence about the biggest gap)"
  },
  "job_matches": [{"title": "string", "why": "string", "salary_range": "string", "fit_score": number 0-100}],
  "interview_questions": [{"question": "string", "why": "string"}],
  "verdict": "Apply|Proceed with Caution|Skip",
  "verdict_reason": "string"
}

Rules:
- All numbers must be plain integers or floats
- 4-6 items per flag array
- Exactly 5 interview_questions, exactly 6 job_matches
- ats_keywords.present: keywords from JD that ARE in the resume (or would be strong)
- ats_keywords.missing: important keywords from JD NOT found in resume (critical for ATS)
- If no resume: match_flags empty, match_score null, ats_keywords.present empty, missing = top 8 keywords from JD
- overall_score: higher = riskier
- risk_breakdown scores: higher = worse"""

    user_prompt = f"""JOB DESCRIPTION:
{jd_text}

{"RESUME:" + chr(10) + resume_text if has_resume else "No resume provided."}

Toxic buzzwords detected: {', '.join(toxic) if toxic else 'none'}

Respond with ONLY the JSON object."""

    def generate():
        full_response = ""
        try:
            with client.messages.stream(
                model="claude-sonnet-4-5",
                max_tokens=4000,
                system=system_prompt,
                messages=[{"role":"user","content":user_prompt}]
            ) as stream:
                for chunk in stream.text_stream:
                    full_response += chunk
                    yield f"data: {json.dumps({'chunk':chunk})}\n\n"

            print(f"Response length: {len(full_response)}")
            try:
                clean = full_response.strip()
                if clean.startswith("```"):
                    clean = clean.split("```")[1]
                    if clean.startswith("json"): clean = clean[4:]
                clean = clean.strip()
                parsed = json.loads(clean)
                save_analysis({
                    "jd": jd_text,
                    "red_flag_count":   len(parsed.get("job_flags",{}).get("red",[])),
                    "green_flag_count": len(parsed.get("job_flags",{}).get("green",[])),
                    "match_red_count":  len(parsed.get("match_flags",{}).get("red",[])),
                    "match_green_count":len(parsed.get("match_flags",{}).get("green",[])),
                    "overall_score":    parsed.get("overall_score",50),
                    "industry":         parsed.get("industry","Unknown"),
                    "verdict":          parsed.get("verdict",""),
                    "toxic_count":      len(toxic),
                    "salary":           parsed.get("salary",{}),
                })
                print("Saved to DB")
            except Exception as e:
                print(f"Parse error: {e}\nPreview: {full_response[:300]}")

            yield f"data: {json.dumps({'done':True})}\n\n"

        except Exception as e:
            print(f"Streaming error: {e}")
            yield f"data: {json.dumps({'error':str(e)})}\n\n"
            yield f"data: {json.dumps({'done':True})}\n\n"

    return Response(generate(), mimetype="text/event-stream",
        headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no","Connection":"keep-alive"})

# ── OFFER LETTER SCANNER ──────────────────────────────────
@app.route("/scan-offer", methods=["POST"])
def scan_offer():
    data = request.json
    offer_text = data.get("offer","").strip()
    if not offer_text:
        return jsonify({"error":"Offer letter text is required"}), 400

    system_prompt = """You are JobFlagger's Offer Letter Scanner. Analyze offer letters for legal traps, unfair terms, and red flags with sharp, honest insight.

CRITICAL: Respond ONLY with a single valid JSON object. No markdown, no backticks. Raw JSON only.

{
  "overall_risk": number 0-100,
  "verdict": "Sign|Review Carefully|Do Not Sign",
  "verdict_reason": "string",
  "red_flags": [{"flag": "string", "detail": "string", "severity": "critical|high|medium"}],
  "green_flags": [{"flag": "string", "detail": "string"}],
  "clauses_found": {
    "non_compete": {"present": boolean, "detail": "string or null"},
    "ip_assignment": {"present": boolean, "detail": "string or null"},
    "at_will": {"present": boolean, "detail": "string or null"},
    "arbitration": {"present": boolean, "detail": "string or null"},
    "clawback": {"present": boolean, "detail": "string or null"},
    "non_disparagement": {"present": boolean, "detail": "string or null"}
  },
  "salary_analysis": {"base": "string", "bonus": "string or null", "equity": "string or null", "market_note": "string"},
  "negotiation_points": ["string", "string", "string"],
  "questions_to_ask": ["string", "string", "string"]
}

Rules:
- Be specific — cite exact language from the offer when flagging issues
- severity critical = could significantly harm candidate legally or financially
- negotiation_points should be concrete and actionable
- Exactly 3 negotiation_points and 3 questions_to_ask"""

    def generate():
        full_response = ""
        try:
            with client.messages.stream(
                model="claude-sonnet-4-5",
                max_tokens=2500,
                system=system_prompt,
                messages=[{"role":"user","content":f"OFFER LETTER:\n{offer_text}\n\nRespond with ONLY the JSON object."}]
            ) as stream:
                for chunk in stream.text_stream:
                    full_response += chunk
                    yield f"data: {json.dumps({'chunk':chunk})}\n\n"

            yield f"data: {json.dumps({'done':True})}\n\n"

        except Exception as e:
            print(f"Offer scan error: {e}")
            yield f"data: {json.dumps({'error':str(e)})}\n\n"
            yield f"data: {json.dumps({'done':True})}\n\n"

    return Response(generate(), mimetype="text/event-stream",
        headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no","Connection":"keep-alive"})

if __name__ == "__main__":
    app.run(debug=True)