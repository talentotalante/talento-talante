import fs from "node:fs";
import path from "node:path";

const CSV_URL =
  process.env.SHEET_CSV_URL ||
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vTTIrqDAzhLHhO71QGSp77uvSoiKvCv0c0c7mUEqfEoYR-1_haO2uqfMSu4DNgS7q9UWin_Q4-QOLeh/pub?output=csv";

// Optional: set SITE_BASE_URL in the workflow (e.g. "https://usuario.github.io/repo")
// If omitted, relative paths are used for redirects and images.
const SITE_BASE_URL = (process.env.SITE_BASE_URL || "").replace(/\/+$/, "");

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\r" && next === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (char === "\n" || char === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripSyntaxForMeta(text) {
  return String(text || "")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, "$1")
    .replace(/\*\*|__|\+\+|~~|`/g, "")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveImageUrl(imgUrl) {
  const trimmed = String(imgUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (SITE_BASE_URL) {
    const cleanRel = trimmed.replace(/^\.?\//, "");
    return `${SITE_BASE_URL}/${cleanRel}`;
  }
  return "";
}

async function main() {
  const res = await fetch(CSV_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch CSV: ${res.status} ${res.statusText}`);
  }

  const csvText = await res.text();
  const rows = parseCSV(csvText);
  if (rows.length < 2) {
    console.log("No data rows found in CSV.");
    return;
  }

  const headers = rows[0].map(h => h.trim().toLowerCase());
  const idx = name => headers.indexOf(name);

  const outDir = path.resolve("articulos");
  fs.mkdirSync(outDir, { recursive: true });

  const articles = rows
    .slice(1)
    .filter(r => r.some(c => String(c || "").trim() !== ""))
    .map((r, i) => ({
      id: String(r[idx("id")] || i + 1).trim(),
      estado: String(r[idx("estado")] || "Publicado").trim(),
      titulo: String(r[idx("titulo")] || "").trim(),
      extracto: String(r[idx("extracto")] || "").trim(),
      imagen_url: String(r[idx("imagen_url")] || "").trim(),
      pie_meme: String(r[idx("pie_meme")] || "").trim()
    }))
    .filter(a => a.estado.toLowerCase() === "publicado" && (a.titulo || a.imagen_url || a.pie_meme));

  let generatedCount = 0;

  for (const item of articles) {
    const safeSlug = item.id.replace(/[^a-zA-Z0-9_-]/g, "");
    if (!safeSlug) continue;

    const titleText = stripSyntaxForMeta(item.titulo || item.pie_meme || "Talento Talante");
    const descText = stripSyntaxForMeta(item.extracto || item.pie_meme || titleText);
    const ogImage = resolveImageUrl(item.imagen_url);
    const targetUrl = `../index.html#articulo=${encodeURIComponent(item.id)}`;
    const canonicalUrl = SITE_BASE_URL
      ? `${SITE_BASE_URL}/articulos/${safeSlug}.html`
      : "";

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeAttr(titleText)} — Talento Talante</title>
  <meta name="description" content="${escapeAttr(descText)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Talento Talante" />
  <meta property="og:title" content="${escapeAttr(titleText)}" />
  <meta property="og:description" content="${escapeAttr(descText)}" />
  ${ogImage ? `<meta property="og:image" content="${escapeAttr(ogImage)}" />` : ""}
  ${canonicalUrl ? `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />` : ""}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeAttr(titleText)}" />
  <meta name="twitter:description" content="${escapeAttr(descText)}" />
  ${ogImage ? `<meta name="twitter:image" content="${escapeAttr(ogImage)}" />` : ""}
  <meta http-equiv="refresh" content="0; url=${escapeAttr(targetUrl)}" />
  <script>
    window.location.replace(${JSON.stringify(targetUrl)});
  </script>
</head>
<body>
  <p>Abriendo artículo en <a href="${escapeAttr(targetUrl)}">Talento Talante</a>...</p>
</body>
</html>
`;

    fs.writeFileSync(path.join(outDir, `${safeSlug}.html`), html, "utf8");
    generatedCount++;
  }

  console.log(`Generated ${generatedCount} article share page(s) in articulos/.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
