#!/usr/bin/env node
// Builds screenshots/index.html: a static gallery of screenshots/admin and screenshots/mobile (make gallery).
// No network, no JS: thumbnails are <img> tags with relative paths, each wrapped in a link to the full image.
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// "07-sites-list.png" -> "07 sites list"
export function labelFor(file) {
  return file.replace(/\.png$/i, '').replace(/[-_]+/g, ' ').trim();
}

export function listImages(dir) {
  try {
    return readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort();
  } catch {
    return [];
  }
}

export function renderGallery(sections, generatedAt) {
  const body = sections
    .map(({ title, folder, files }) => {
      const cards = files.length
        ? files
            .map((f) => {
              const href = `${encodeURIComponent(folder)}/${encodeURIComponent(f)}`;
              return `<figure><a href="${escapeHtml(href)}"><img loading="lazy" src="${escapeHtml(href)}" alt="${escapeHtml(labelFor(f))}"></a><figcaption>${escapeHtml(labelFor(f))}</figcaption></figure>`;
            })
            .join('\n')
        : '<p class="empty">No screenshots yet.</p>';
      return `<h2>${escapeHtml(title)} <small>(${files.length})</small></h2>\n<div class="grid">\n${cards}\n</div>`;
    })
    .join('\n');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>StaffSync screenshots</title>
<style>
body{font:14px system-ui,sans-serif;margin:24px;background:#f6f7f9;color:#1c2330}
small{color:#667;font-weight:400}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:16px}
figure{margin:0;background:#fff;border:1px solid #dde;border-radius:8px;padding:8px}
img{width:100%;height:240px;object-fit:cover;object-position:top;display:block;border-radius:4px;background:#eef}
figcaption{margin-top:6px;font-size:12px}.empty{color:#667}
</style></head><body>
<h1>StaffSync screenshots</h1>
<p>Generated ${escapeHtml(generatedAt)}. Click a thumbnail for the full image.</p>
${body}
</body></html>
`;
}

export function build(root, now = new Date()) {
  const sections = [
    { title: 'Admin', folder: 'admin' },
    { title: 'Mobile', folder: 'mobile' },
  ].map((s) => ({ ...s, files: listImages(join(root, s.folder)) }));
  mkdirSync(root, { recursive: true });
  const out = join(root, 'index.html');
  writeFileSync(out, renderGallery(sections, now.toISOString()));
  return { out, counts: sections.map((s) => `${s.title}: ${s.files.length}`).join(', ') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'screenshots');
  const { out, counts } = build(root);
  console.log(`gallery: ${out} (${counts})`);
}
