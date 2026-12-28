import fs from 'node:fs';
import path from 'node:path';

const OLD = `      - when: short
        columns: [215px, { share: main }, { share: side }]
        rows: [auto, 'minmax(0, 1fr)', auto]
        areas:
          - top   top  top
          - board main side
          - dock  dock dock
        regions:
          main: { regions: [strip, lead], flow: column, fit: contain, width: 660, zoom: [0.35, 1.15], overflow: wheel }
          side: { regions: [match, answer], flow: column, fit: contain, width: 580, zoom: [0.35, 1.15], overflow: wheel }
          strip: { width: 660, keepWidth: true }
          lead: { width: 660, keepWidth: true }
          match: { width: 620, keepWidth: true }
          answer: { width: 560, keepWidth: true }
          top: { regions: [parts, title, menu, close], flow: row, grow: title }`;

const NEW = `      - when: short
        columns: [225px, { share: main }, { share: side }]
        rows: [auto, 'minmax(0, 1fr)', auto]
        areas:
          - top   top  top
          - board main side
          - dock  dock dock
        regions:
          main: { regions: [strip, lead], flow: column, fit: contain, width: 760, zoom: [0.28, 1.15], overflow: wheel }
          side: { regions: [match, answer], flow: column, fit: contain, width: 580, zoom: [0.28, 1.15], overflow: wheel }
          strip: { width: 760, keepWidth: true }
          lead: { width: 660, keepWidth: true }
          match: { width: 620, keepWidth: true }
          answer: { width: 560, keepWidth: true }
          top: { regions: [parts, title, menu, close], flow: row, grow: title }`;

const dir = 'prototypes/45-logic-remaining-units/content/workflows';
let count = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.yaml'))) {
  const p = path.join(dir, f);
  const src = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  if (src.includes(OLD)) {
    fs.writeFileSync(p, src.replace(OLD, NEW), 'utf8');
    count++;
  }
}
console.log('Updated workflows:', count);
if (count !== 11) process.exit(1);
