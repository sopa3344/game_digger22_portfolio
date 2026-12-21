'use strict';

// Snapshot the selection before waiting for the artwork. The inquiry form is private.
async function downloadEstimatePDF(quote) {
  if (!quote?.parts?.length) throw new Error('견적 항목을 먼저 선택하세요.');
  const descriptions = new Map();
  for (const input of document.querySelectorAll('#estimate input[data-price]')) {
    const description = input.closest('.option').querySelector('.scope-text');
    descriptions.set(input.dataset.label, description.textContent.trim());
  }
  const items = quote.parts.map(({ name, amount, included }) => ({
    name, amount, scope: descriptions.get(name) + (included ? ' ' + included + '.' : '')
  }));
  const terms = [...document.querySelectorAll('#estimate .terms p')].map(p => p.textContent.trim());
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const email = 'gamedigger3@gmail.com';
  const website = 'game-digger22-portfolio.vercel.app';

  const logo = await new Promise(resolve => {
    const image = new Image();
    const timeout = setTimeout(() => resolve(null), 1400);
    image.onload = image.onerror = () => {
      clearTimeout(timeout);
      resolve(image.naturalWidth ? image : null);
    };
    image.src = '/brand/lockup.svg';
  });

  // A4 points, rendered at 240 dpi. This preserves Korean on PDF viewers without CJK fonts.
  const W = 595.28, H = 841.89, L = 40, R = W - L;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * 240 / 72);
  canvas.height = Math.round(H * 240 / 72);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('이 브라우저에서 PDF를 만들 수 없습니다.');
  ctx.scale(canvas.width / W, canvas.height / H);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  const ink = '#141418', muted = '#515157', accent = '#ff521c';
  const font = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
  const lines = [];
  function text(value, x, y, size, weight = 400, color = ink, right = false, maxWidth = R - L) {
    ctx.font = weight + ' ' + size + 'px ' + font;
    const width = Math.min(ctx.measureText(value).width, maxWidth);
    const start = right ? x - width : x;
    ctx.fillStyle = color;
    ctx.fillText(value, start, y, width);
    lines.push({ value, x: start, y, size, width });
  }
  function rule(y, color = '#cfcfd3', height = .5) {
    ctx.fillStyle = color;
    ctx.fillRect(L, y, R - L, height);
  }
  function wrap(value, size, width) {
    ctx.font = '400 ' + size + 'px ' + font;
    const rows = [];
    for (const word of value.split(/\s+/)) {
      const last = rows.length - 1;
      const next = rows[last] + ' ' + word;
      if (last < 0 || ctx.measureText(next).width > width) rows.push(word);
      else rows[last] = next;
    }
    return rows;
  }

  if (logo) ctx.drawImage(logo, L, 34, 151, 151 * 84 / 590);
  else text('game_digger22', L, 53, 20, 800);
  text('작성일   ' + date.replaceAll('-', '. '), R, 51, 10, 500, muted, true);
  rule(75, ink, 1);
  text('예상 견적서', L, 122, 28, 800);
  text('선택한 작업 ' + items.length + '건', R, 121, 11, 600, ink, true);
  if (quote.pack) {
    text(quote.pack.name, L, 149, 14, 700);
    text(quote.schedule, L, 167, 10, 400, muted);
  }
  if (quote.bonus && !quote.pack) terms.unshift('추가 작업을 포함한 제작 기간은 별도로 협의합니다.');

  const count = items.length;
  const head = 164 + (6 - count) * 5;
  const step = Math.min(86, 59 + (6 - count) * 8);
  text('작업명과 제공 범위', L, head, 10, 600, muted);
  text('한 건 기준 시작가', R, head, 10, 600, muted, true);
  let y = head + 11;
  rule(y, ink, 1);
  items.forEach(({ name, amount, scope }, i) => {
    const rows = wrap(scope, 10, R - L - 104);
    const base = y + (step - rows.length * 14) / 2 + 3;
    text(String(i + 1).padStart(2, '0'), L, base, 10, 500, muted);
    text(name, L + 25, base, 12.6, 700);
    text(amount, R, base, 13, 700, ink, true);
    rows.forEach((row, j) => text(row, L + 25, base + 17 + 14 * j, 10, 400, muted));
    y += step;
    if (i + 1 < count) rule(y);
  });
  rule(y, accent, 2);
  text('예상 시작가', L, y + 35, 15, 700);
  text('세금과 실비 별도', L, y + 54, 10, 500, muted);
  text(quote.total.toLocaleString('ko-KR') + '원', R, y + 36, 24, 800, ink, true);
  text(quote.formatted + '부터', R, y + 54, 10, 500, muted, true);
  rule(y + 74, ink, 1);

  y = Math.max(540, y + 111);
  text('견적 기준', L, y, 12, 700);
  for (const paragraph of terms) {
    y += 5;
    for (const row of wrap(paragraph, 10, R - L)) {
      y += 16;
      text(row, L, y, 10, 400, muted);
    }
  }
  rule(758, ink, 1);
  text('game_digger22   장은태', L, 782, 11, 700);
  text(email, R, 782, 11, 600, ink, true);
  text('협업 문의', L, 800, 9.6, 500, muted);
  text(website, R, 800, 9.6, 500, muted, true);

  const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .95));
  if (jpeg?.type !== 'image/jpeg') throw new Error('PDF를 만들 수 없습니다.');
  const pdf = makePDF(jpeg, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(pdf);
  anchor.download = 'game_digger22_예상견적서_' + date.replaceAll('-', '') + '.pdf';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
  return pdf;

  // PDF objects are byte-counted, including binary streams. Only the rendered document
  // and its search layer are embedded; the browser never uploads a file or a selection.
  function makePDF(image, width, height) {
    const objects = [];
    const add = data => objects.push(new Blob([data]));
    const stream = (keys, data) => {
      const body = new Blob([data]);
      return add(new Blob(['<< ' + keys + ' /Length ' + body.size + ' >>\nstream\n', body, '\nendstream']));
    };
    const ref = id => id + ' 0 R';
    const fixed = n => Number(n.toFixed(3));
    const hex = (n, digits) => n.toString(16).padStart(digits, '0');
    const catalog = add('<< /Type /Catalog /Pages 2 0 R /Lang (ko-KR) >>');
    add('<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
    add(''); // Page is finalized after the resources.
    const artwork = stream('/Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', image);

    // Matching text positions and a Unicode map allow search and copy without a font CDN.
    const chars = [...new Set(lines.map(line => line.value).join(''))];
    const glyph = stream('', '1000 0 d0');
    const fonts = [];
    for (let offset = 0; offset < chars.length; offset += 240) {
      const chunk = chars.slice(offset, offset + 240);
      const names = chunk.map((_, i) => '/g' + i);
      let map = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
        '/CMapName /GDUnicode' + offset + ' def\n/CMapType 2 def\n' +
        '1 begincodespacerange\n<00> <ff>\nendcodespacerange\n';
      for (let i = 0; i < chunk.length; i += 100) {
        const block = chunk.slice(i, i + 100);
        map += block.length + ' beginbfchar\n';
        block.forEach((char, j) => {
          map += '<' + hex(i + j + 1, 2) + '> <' + hex(char.charCodeAt(0), 4) + '>\n';
        });
        map += 'endbfchar\n';
      }
      const unicode = stream('', map + 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend');
      const fontId = add('<< /Type /Font /Subtype /Type3 /FontBBox [0 -200 1000 850] ' +
        '/FontMatrix [0.001 0 0 0.001 0 0] /FirstChar 1 /LastChar ' + chunk.length +
        ' /Widths [' + '1000 '.repeat(chunk.length) + '] /Resources << >> /CharProcs << ' +
        names.map(name => name + ' ' + ref(glyph)).join(' ') +
        ' >> /Encoding << /Type /Encoding /Differences [1 ' + names.join(' ') +
        '] >> /ToUnicode ' + ref(unicode) + ' >>');
      fonts.push('/F' + fonts.length + ' ' + ref(fontId));
    }
    let content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /PageImage Do Q\nBT\n3 Tr\n';
    for (const { value, x, y, width, size } of lines) {
      content += '1 0 0 1 ' + fixed(x) + ' ' + fixed(H - y) + ' Tm ' +
        fixed(100 * width / size / value.length) + ' Tz ';
      let fontIndex = -1;
      for (const char of value) {
        const index = chars.indexOf(char);
        if (fontIndex !== Math.floor(index / 240)) {
          if (fontIndex >= 0) content += '> Tj ';
          fontIndex = Math.floor(index / 240);
          content += '/F' + fontIndex + ' ' + size + ' Tf <';
        }
        content += hex(index % 240 + 1, 2);
      }
      content += '> Tj\n';
    }
    const pageContent = stream('', content + 'ET');
    const links = lines.slice(-4).filter(line => [email, website].includes(line.value)).map(line => {
      const target = line.value === email ? 'mailto:' + email : 'https://' + website + '/';
      const box = [line.x - 2, H - line.y - 4, R + 2, H - line.y + line.size + 1].map(fixed);
      return ref(add('<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [' + box.join(' ') +
        '] /A << /S /URI /URI (' + target + ') >> >>'));
    });
    objects[2] = new Blob(['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H +
      '] /Resources << /XObject << /PageImage ' + ref(artwork) + ' >> /Font << ' + fonts.join(' ') +
      ' >> >> /Contents ' + ref(pageContent) + ' /Annots [' + links.join(' ') + '] >>']);
    const chunks = [new Blob(['%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'])];
    let cursor = chunks[0].size;
    let xref = 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n';
    objects.forEach((object, index) => {
      xref += String(cursor).padStart(10, '0') + ' 00000 n \n';
      const chunk = new Blob([index + 1 + ' 0 obj\n', object, '\nendobj\n']);
      chunks.push(chunk);
      cursor += chunk.size;
    });
    chunks.push(xref + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + ref(catalog) +
      ' >>\nstartxref\n' + cursor + '\n%%EOF\n');
    return new Blob(chunks, {type: 'application/pdf'});
  }
}
