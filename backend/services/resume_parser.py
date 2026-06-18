"""Parse PDF/DOCX resumes → structured profile data."""
import re
from pathlib import Path
from typing import Optional


def extract_text(file_path: str) -> str:
    path = Path(file_path)
    ext = path.suffix.lower()
    if ext == ".pdf":
        return _fix_encoding(_extract_pdf(file_path))
    elif ext in (".docx", ".doc"):
        return _fix_encoding(_extract_docx(file_path))
    return ""


def _fix_encoding(text: str) -> str:
    """Fix common PDF font-encoding artifacts."""
    # Some PDFs encode the 'ti' ligature at the '@' code point.
    # Detect: @ flanked by letters on both sides with no dot in the right-hand word
    # (real email separator always has word@domain.tld — dot present within ~40 chars).
    def maybe_ligature(m: re.Match) -> str:
        pos = m.end()
        right_ctx = m.string[pos: pos + 40]
        if re.match(r"[a-zA-Z0-9._%+\-]*\.[a-zA-Z]{2,}", right_ctx):
            return "@"   # real email separator — keep
        return "ti"      # ligature artifact — restore

    text = re.sub(r"(?<=[a-zA-Z])@(?=[a-zA-Z])", maybe_ligature, text)

    # Common Unicode ligature replacements (fi, fl, ffi, ffl, st, ct)
    ligatures = {
        "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi",
        "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st",
        "’": "'", "‘": "'", "“": '"', "”": '"',
        "–": "-", "—": "-",
    }
    for char, replacement in ligatures.items():
        text = text.replace(char, replacement)

    return text


def _extract_pdf(path: str) -> str:
    import pdfplumber
    parts = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            t = page.extract_text()
            if t:
                parts.append(t)
    return "\n".join(parts)


def _extract_docx(path: str) -> str:
    from docx import Document
    doc = Document(path)
    return "\n".join(p.text for p in doc.paragraphs if p.text.strip())


# ── Section detection ─────────────────────────────────────────────────────

_SECTION_HEADERS = {
    "experience": re.compile(
        r"^\s*(?:work\s+)?(?:professional\s+)?experience|employment(?:\s+history)?|work\s+history",
        re.IGNORECASE,
    ),
    "education": re.compile(
        r"^\s*education(?:al\s+background)?|academic(?:\s+background)?|qualifications?",
        re.IGNORECASE,
    ),
    "skills": re.compile(
        r"^\s*(?:technical\s+)?skills?\b|technologies\b|competenc(?:ies|y)|tools?\b(?:\s+&\s+technologies)?|tech(?:nical)?\s+stack",
        re.IGNORECASE,
    ),
    "projects": re.compile(
        r"^\s*(?:personal\s+|side\s+|academic\s+|open[\s\-]?source\s+|notable\s+|selected\s+|key\s+|featured\s+)?projects?(?:\s+&\s+(?:achievements?|work|publications?))?$"
        r"|^\s*(?:portfolio|open[\s\-]?source(?:\s+contributions?)?|notable\s+work|selected\s+work|personal\s+work|my\s+work|things\s+i.?ve\s+built)$",
        re.IGNORECASE,
    ),
    "summary": re.compile(
        r"^\s*(?:professional\s+)?summary|profile|objective|about\s+me",
        re.IGNORECASE,
    ),
    "certifications": re.compile(
        r"^\s*certifications?|licen[sc]es?|credentials?|courses?",
        re.IGNORECASE,
    ),
}


def _split_sections(text: str) -> dict[str, list[str]]:
    """Split resume text into named sections by detecting header lines."""
    lines = text.split("\n")
    sections: dict[str, list[str]] = {"_header": []}
    current = "_header"

    for line in lines:
        stripped = line.strip()
        matched = None
        for name, pattern in _SECTION_HEADERS.items():
            # Header line: matches pattern AND is short (not a sentence)
            if pattern.match(stripped) and len(stripped) < 60:
                matched = name
                break
        if matched:
            current = matched
            if matched not in sections:
                sections[matched] = []
        else:
            sections.setdefault(current, []).append(line)

    return sections


def parse_resume(text: str) -> dict:
    sections = _split_sections(text)

    return {
        "name": _find_name(text),
        "emails": _find_emails(text),
        "phones": _find_phones(text),
        "linkedin": _find_linkedin(text),
        "github": _find_github(text),
        "years_of_experience": _find_years_explicit(text),
        "summary": _parse_summary(sections),
        "skills": _parse_skills(text, sections),
        "experience": _parse_experience(sections),
        "education": _parse_education(sections),
        "projects": _parse_projects(sections),
        "certifications": _parse_certifications(sections),
    }


# ── Basic contact ─────────────────────────────────────────────────────────

def _find_emails(text: str) -> list[str]:
    return list(set(re.findall(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}", text)))


def _find_phones(text: str) -> list[str]:
    raw = re.findall(r"(?:\+?1[\s\-.]?)?\(?\d{3}\)?[\s\-.]?\d{3}[\s\-.]?\d{4}", text)
    return list(set(r.strip() for r in raw))


def _find_linkedin(text: str) -> Optional[str]:
    m = re.search(r"linkedin\.com/in/[\w\-]+", text, re.IGNORECASE)
    return f"https://{m.group()}" if m else None


def _find_github(text: str) -> Optional[str]:
    m = re.search(r"github\.com/[\w\-]+", text, re.IGNORECASE)
    return f"https://{m.group()}" if m else None


def _find_name(text: str) -> Optional[str]:
    for line in text.split("\n")[:10]:
        line = line.strip()
        if not line or "@" in line or len(line) > 60 or ":" in line:
            continue
        words = line.split()
        if 2 <= len(words) <= 4 and all(w[0].isupper() for w in words if w and w[0].isalpha()):
            return line
    return None


def _find_years_explicit(text: str) -> Optional[int]:
    """Only extract if explicitly stated — never guess from date spans."""
    patterns = [
        r"(\d+)\+?\s+years?\s+of\s+(?:professional\s+)?experience",
        r"(\d+)\+?\s+years?\s+(?:in|of)\s+(?:the\s+)?(?:industry|field|software|tech)",
        r"experience\s+of\s+(\d+)\+?\s+years?",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            return int(m.group(1))
    return None


# ── Section parsers ───────────────────────────────────────────────────────

def _section_text(sections: dict, key: str) -> str:
    return "\n".join(sections.get(key, [])).strip()


def _parse_summary(sections: dict) -> Optional[str]:
    t = _section_text(sections, "summary")
    if not t:
        # Fall back: first non-empty paragraph from header block
        header = _section_text(sections, "_header")
        paras = [p.strip() for p in re.split(r"\n{2,}", header) if len(p.strip()) > 60]
        return paras[0] if paras else None
    return t[:800] if t else None


_KNOWN_TECH = [
    "Python", "JavaScript", "TypeScript", "React", "Next.js", "Vue", "Angular",
    "Node.js", "Express", "FastAPI", "Django", "Flask", "Spring", "Laravel",
    "SQL", "PostgreSQL", "MySQL", "SQLite", "MongoDB", "Redis", "Elasticsearch",
    "Docker", "Kubernetes", "Terraform", "Ansible", "CI/CD", "Jenkins", "GitHub Actions",
    "AWS", "GCP", "Azure", "Firebase", "Supabase", "Vercel", "Heroku",
    "Git", "GitHub", "GitLab", "Bitbucket",
    "Java", "C++", "C#", "Go", "Rust", "Swift", "Kotlin", "Dart", "Flutter", "R",
    "GraphQL", "REST", "gRPC", "WebSocket", "OpenAPI",
    "Machine Learning", "Deep Learning", "NLP", "Computer Vision",
    "TensorFlow", "PyTorch", "scikit-learn", "Keras", "XGBoost",
    "Pandas", "NumPy", "OpenCV", "Hugging Face", "LangChain",
    "Linux", "Bash", "Shell", "Nginx", "Apache",
    "Figma", "Photoshop", "Illustrator", "Canva",
    "Jira", "Confluence", "Notion", "Postman",
    "HTML", "CSS", "Sass", "Tailwind", "Bootstrap", "Material UI",
    "Unity", "Unreal", "OpenGL", "Vulkan",
    "Hadoop", "Spark", "Kafka", "Airflow", "dbt", "Snowflake", "BigQuery",
    "Solidity", "Web3.js", "Ethereum",
    "MATLAB", "LabVIEW",
]
_KNOWN_TECH_LOWER = {k.lower(): k for k in _KNOWN_TECH}


def _parse_skills(text: str, sections: dict) -> list[str]:
    """Match only known technical keywords — never freeform words from resume text."""
    found: set[str] = set()
    lower = text.lower()
    for kl, k in _KNOWN_TECH_LOWER.items():
        # Word-boundary match to avoid "Go" inside "Google" etc.
        if re.search(r"(?<![a-zA-Z])" + re.escape(kl) + r"(?![a-zA-Z])", lower):
            found.add(k)
    return sorted(found)


def _parse_experience(sections: dict) -> list[dict]:
    """Parse work experience into list of {title, company, dates, description}."""
    text = _section_text(sections, "experience")
    if not text:
        return []

    entries = []
    # Split on lines that look like job titles or company names (contain a year or separator)
    blocks = re.split(r"\n(?=\S)", text)  # new block when non-indented line starts

    for block in blocks:
        block = block.strip()
        if not block:
            continue
        lines = [l.strip() for l in block.split("\n") if l.strip()]
        if not lines:
            continue

        title_line = lines[0]
        company = None
        dates = None
        desc_lines = []

        # Find date range anywhere in first 3 lines
        date_pat = re.compile(
            r"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)?\.?\s*\d{4})"
            r"\s*[-–—to]+\s*"
            r"((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)?\.?\s*\d{4}|Present|Current|Now)",
            re.IGNORECASE,
        )

        for i, line in enumerate(lines[:3]):
            dm = date_pat.search(line)
            if dm:
                dates = dm.group(0)
                # Company often on same line or next
                cleaned = line[: dm.start()].strip(" |–—-")
                if cleaned and i == 0:
                    # "Title | Company  2020–2023" pattern
                    parts = re.split(r"\s*[|,@]\s*|\s{2,}", cleaned)
                    if len(parts) >= 2:
                        title_line = parts[0].strip()
                        company = parts[1].strip()
                elif cleaned and i > 0:
                    company = cleaned or company
            elif i == 1 and not company:
                company = line if len(line) < 80 else None
            elif i > 1:
                desc_lines.append(line)

        desc_lines.extend(lines[3:])

        entries.append({
            "title": title_line[:120],
            "company": company,
            "dates": dates,
            "description": " ".join(desc_lines)[:500] if desc_lines else None,
        })

    return entries[:10]  # cap at 10 positions


def _parse_education(sections: dict) -> list[dict]:
    text = _section_text(sections, "education")
    if not text:
        return []

    entries = []
    blocks = re.split(r"\n(?=\S)", text)

    degree_pat = re.compile(
        r"\b(?:B\.?S\.?|B\.?E\.?|B\.?Tech|M\.?S\.?|M\.?Tech|MBA|Ph\.?D|Bachelor|Master|Associate|Diploma)\b",
        re.IGNORECASE,
    )
    year_pat = re.compile(r"\b((?:19|20)\d{2})\b")

    for block in blocks:
        block = block.strip()
        if not block:
            continue
        lines = [l.strip() for l in block.split("\n") if l.strip()]
        degree = None
        institution = None
        years = []

        for line in lines:
            if degree_pat.search(line):
                degree = line[:150]
            elif not institution and len(line) < 100:
                institution = line
            ys = year_pat.findall(line)
            years.extend(ys)

        if degree or institution:
            entries.append({
                "degree": degree,
                "institution": institution,
                "years": sorted(set(years)),
            })

    return entries[:6]


_ACTION_VERBS = re.compile(
    r"^(?:developed?|built|created?|designed?|implemented?|worked?|led|managed?|used?|"
    r"utilized?|integrated?|deployed?|automated?|optimized?|architected?|established?|"
    r"contributed?|maintained?|improved?|reduced?|increased?|achieved?|delivered?|"
    r"collaborated?|researched?|analyzed?|migrated?|refactored?|wrote|added?|"
    r"responsible|handles?|helps?|allows?|enables?|provides?|supports?)\b",
    re.IGNORECASE,
)
_TECH_LABEL = re.compile(
    r"^(?:tech(?:nologies|\s+stack)?|stack|built\s+with|tools?|languages?|frameworks?|description)\s*[:\-]",
    re.IGNORECASE,
)


_DATE_IN_LINE = re.compile(
    r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b.*\b(?:20\d{2}|19\d{2})\b"
    r"|\b(?:20\d{2}|19\d{2})\b\s*[-–]\s*\b(?:20\d{2}|19\d{2}|Present|Current|Now)\b",
    re.IGNORECASE,
)


def _is_project_title(line: str) -> bool:
    line = line.strip()
    if not line or len(line) > 130:
        return False
    if _TECH_LABEL.match(line):
        return False
    if _ACTION_VERBS.match(line):
        return False
    if line.startswith(("•", "*", "-", "–", "·")):
        return False
    if line.endswith((".","!","?",",")):
        return False
    # Lines with a trailing date range are project/experience title lines
    if _DATE_IN_LINE.search(line):
        return True
    if re.search(r"\b(?:using|with|for|from|that|which|by|to|and|the)\b", line, re.I) and len(line) > 30:
        return False
    words = line.split()
    return 1 <= len(words) <= 8


def _extract_tech_from_parens(name: str) -> tuple[str, list[str]]:
    """Pull tech from parens/brackets in project name."""
    tech: list[str] = []
    for m in re.finditer(r"[\(\[]([\w\s,./|+#\-]+)[\)\]]", name):
        candidates = [t.strip() for t in re.split(r"[,|/]", m.group(1)) if t.strip()]
        good = [c for c in candidates if 1 <= len(c) <= 25 and not re.search(r"\b(?:and|the|for|with|a|an|in|of)\b", c, re.I)]
        tech.extend(good)
        name = name[: m.start()] + name[m.end():]
    return name.strip(" |-–:").strip(), tech


def _parse_projects(sections: dict) -> list[dict]:
    text = _section_text(sections, "projects")
    if not text:
        return []

    # Strip stray section headers that bled into the projects section.
    # Use \b so partial matches like "SkillCart" (starts with "skill") are not affected.
    text = re.sub(
        r"(?im)^\s*(?:(?:work\s+)?experience|education(?:al\s+background)?|skills?\b|certifications?|summary|objective|awards?)\s*$",
        "", text,
    ).strip()

    # ── Strategy A: blank-line separated ────────────────────────────────
    blocks_a = [b.strip() for b in re.split(r"\n\s*\n", text) if b.strip()]

    # ── Strategy B: bullet / numbered list ───────────────────────────────
    blocks_b = [b.strip() for b in re.split(r"\n(?=\s*[\•\*\-–·]\s+|\s*\d+[\.\)]\s+)", text) if b.strip()]

    # ── Strategy C: state-machine on title vs. description lines ─────────
    blocks_c: list[str] = []
    if len(blocks_a) <= 1:
        lines = [l.rstrip() for l in text.split("\n")]
        current: list[str] = []
        prev_was_content = False
        for line in lines:
            stripped = line.strip()
            if not stripped:
                prev_was_content = False
                continue
            is_title = _is_project_title(stripped)
            if is_title and prev_was_content and current:
                blocks_c.append("\n".join(current))
                current = []
            current.append(stripped)
            prev_was_content = True
        if current:
            blocks_c.append("\n".join(current))

    # Priority: A (blank-line) > C (state-machine) > B (bullet-split)
    # B can fragment individual project bullets into fake projects, so use it last.
    raw_blocks = next(
        (b for b in [blocks_a, blocks_c, blocks_b] if len(b) > 1),
        blocks_a or blocks_c or blocks_b or [text],
    )

    entries: list[dict] = []
    seen_names: set[str] = set()

    for block in raw_blocks:
        # Clean leading bullets/numbers from each line
        lines = [
            re.sub(r"^\s*[\•\*\-–·]\s*|^\s*\d+[\.\)]\s*", "", l).strip()
            for l in block.split("\n") if l.strip()
        ]
        if not lines:
            continue

        name_line = lines[0]
        remaining = lines[1:]

        # Extract tech from explicit label line
        tech: list[str] = []
        desc_lines: list[str] = []
        for line in remaining:
            tm = _TECH_LABEL.match(line)
            if tm:
                rest = line[tm.end():].strip()
                tech = [t.strip() for t in re.split(r"[,|/]", rest) if t.strip()]
            else:
                desc_lines.append(line)

        # Extract tech from parens/brackets in name
        if not tech:
            name_line, tech = _extract_tech_from_parens(name_line)

        # Pipe separator "Name | Tech, Tech"
        if " | " in name_line and not tech:
            parts = name_line.split(" | ", 1)
            name_line = parts[0].strip()
            tech = [t.strip() for t in parts[1].split(",") if t.strip()]

        # Also check first desc line for parens tech if still empty
        if not tech and desc_lines:
            _, tech2 = _extract_tech_from_parens(desc_lines[0])
            if tech2:
                tech = tech2

        # Strip trailing date range from project name
        name_clean = _DATE_IN_LINE.sub("", name_line).strip(" |-–:")
        if not name_clean or len(name_clean) < 2:
            continue
        norm = name_clean.lower()
        if norm in seen_names:
            continue
        seen_names.add(norm)

        desc = " ".join(desc_lines)[:600] if desc_lines else None
        entries.append({
            "name": name_clean[:120],
            "description": desc,
            "tech": tech,
        })

    return entries[:20]


def _parse_certifications(sections: dict) -> list[str]:
    text = _section_text(sections, "certifications")
    if not text:
        return []
    certs = []
    for line in text.split("\n"):
        line = line.strip().lstrip("•-*").strip()
        if line and len(line) > 3:
            certs.append(line[:150])
    return certs[:10]


# ── Apply helpers ─────────────────────────────────────────────────────────

def build_apply_data(user_profile: dict, resume_text: Optional[str]) -> dict:
    data = dict(user_profile)
    if resume_text:
        parsed = parse_resume(resume_text)
        if not data.get("phone") and parsed["phones"]:
            data["phone"] = parsed["phones"][0]
        if not data.get("linkedin_url") and parsed["linkedin"]:
            data["linkedin_url"] = parsed["linkedin"]
        if not data.get("github_url") and parsed["github"]:
            data["github_url"] = parsed["github"]
        if not data.get("full_name") and parsed["name"]:
            data["full_name"] = parsed["name"]
        if not data.get("years_of_experience") and parsed["years_of_experience"]:
            data["years_of_experience"] = parsed["years_of_experience"]
        if not data.get("skills"):
            data["skills"] = parsed["skills"]
        data["_resume_emails"] = parsed["emails"]
        data["_resume_summary"] = parsed["summary"]
        data["_resume_experience"] = parsed["experience"]
        data["_resume_education"] = parsed["education"]
    return data


def required_fields_missing(apply_data: dict) -> list[dict]:
    required = [
        ("full_name", "Full name"),
        ("email", "Email address"),
        ("phone", "Phone number"),
    ]
    return [
        {"field": f, "label": lbl}
        for f, lbl in required
        if not apply_data.get(f)
    ]
