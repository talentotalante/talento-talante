import fs from "node:fs/promises";
import path from "node:path";

const SHEET_CSV_URL =
  process.env.SHEET_CSV_URL ||
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vTTIrqDAzhLHh071Q0Sp77uvSoiKvCv0c0c7mUEqfEoYR-1_ha02uqfMSu4/pub?output=csv";

const DEFAULT_SITE_BASE_URL = "https://talentotalante.github.io/talento-talante";
const SITE_BASE_URL = (process.env.SITE_BASE_URL || DEFAULT_SITE_BASE_URL).replace(
  /\/+$/,
  ""
);

const OUT_DIR = path.resolve("articulos");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());

  return rows
    .slice(1)
    .filter((r) => r.some((cell) => cell.trim() !== ""))
    .map((r) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = (r[idx] ?? "").trim();
      });
      return obj;
    });
}

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toAbsoluteUrl(rawUrl) {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const cleanedPath = trimmed.replace(/^\.?\//, "");
  return `${SITE_BASE_URL}/${cleanedPath}`;
}

function slugifyId(id) {
  return String(id || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
}

function buildShareHtml(article, safeId) {
  const title = article.titulo || `Artículo ${safeId}`;
  const fullTitle = `${title} - Talento Talante`;
  const description =
    article.extracto ||
    article.subtitulo ||
    "Artículo de Talento Talante sobre Recursos Humanos y ámbito laboral.";
  const shareUrl = `${SITE_BASE_URL}/articulos/${safeId}.html`;
  const targetUrl = `../index.html#articulo=${encodeURIComponent(safeId)}`;
  const imageUrl = toAbsoluteUrl(article.imagen_url || article.imagen);

  const imageMetaTags = imageUrl
    ? [
        `  <meta property="og:image" content="${escapeHtml(imageUrl)}" />`,
        `  <meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`,
      ].join("\n")
    : "";

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <link rel="canonical" href="${escapeHtml(shareUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="Talento Talante" />
  <meta property="og:url" content="${escapeHtml(shareUrl)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
${imageMetaTags}
  <meta name="twitter:card" content="${imageUrl ? "summary_large_image" : "summary"}" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <script>
    window.location.replace(${JSON.stringify(targetUrl)});
  </script>
</head>
<body>
  <p>Abriendo artículo en <a href="${escapeHtml(targetUrl)}">Talento Talante</a>...</p>
</body>
</html>
`;
}

async function main() {
  const response = await fetch(SHEET_CSV_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to fetch CSV: ${response.status} ${response.statusText}`);
  }

  const csvText = await response.text();
  const records = parseCsv(csvText);

  const published = records.filter(
    (item) => (item.estado || "").toLowerCase() === "publicado"
  );

  await fs.rm(OUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUT_DIR, { recursive: true });

  let count = 0;
  for (const article of published) {
    const safeId = slugifyId(article.id);
    if (!safeId) continue;

    const html = buildShareHtml(article, safeId);
    await fs.writeFile(path.join(OUT_DIR, `${safeId}.html`), html, "utf8");
    count++;
  }

  console.log(`Generated ${count} article share page(s) in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
