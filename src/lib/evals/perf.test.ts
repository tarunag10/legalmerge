import { describe, expect, it } from 'vitest';
import { buildDocx, docXml, para, run } from '../docx/__fixtures__/docxBuilder';
import { mergeRows } from '../merge/engine';

/** Deterministic incompressible bytes, so the fixture is a real 60 kB package. */
function fillerBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let seed = 0x12345678;
  for (let index = 0; index < length; index += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[index] = seed & 0xff;
  }
  return bytes;
}

async function performanceTemplate(): Promise<Uint8Array> {
  const paragraphs = [
    para(run('Dear {{ClientName}},')),
    para(run('Matter: {{Matter}}')),
    para(run('Reference: {{Reference}}')),
  ];
  for (let page = 1; page <= 6; page += 1) {
    for (let line = 1; line <= 12; line += 1) {
      paragraphs.push(
        para(
          run(
            `Clause ${page}.${line}: the parties agree to the terms set out in this letter and its schedule.`,
          ),
        ),
      );
    }
    paragraphs.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
  }
  paragraphs.push(para(run('Amount: {{Amount}}')));
  return buildDocx(
    { 'word/document.xml': docXml(paragraphs.join('')) },
    { 'word/media/filler.bin': fillerBytes(50_000) },
  );
}

describe('performance', () => {
  it('merges 500 rows with a 60 kB template in under 6 seconds', async () => {
    const template = await performanceTemplate();
    expect(template.length).toBeGreaterThanOrEqual(60_000);
    expect(template.length).toBeLessThan(66_000);

    const rows = Array.from({ length: 500 }, (_, index) => {
      const number = String(index + 1).padStart(4, '0');
      return {
        ClientName: `Client ${number}`,
        Matter: `Matter ${number}`,
        Reference: `REF-${number}`,
        Amount: `$${(index + 1) * 10}.00`,
      };
    });

    // Warm up the code paths, so the timed run is not the first run.
    const options = { fileNamePattern: '{{ClientName}}_{{Index}}' } as const;
    await mergeRows(template, rows.slice(0, 10), options);

    const started = performance.now();
    const outputs = await mergeRows(template, rows, options);
    const elapsed = performance.now() - started;

    // Report the number so it shows in CI logs.
    console.log(
      `Perf: 500 rows x ${(template.length / 1024).toFixed(1)} kB template in ${elapsed.toFixed(0)} ms`,
    );

    expect(outputs).toHaveLength(500);
    expect(outputs[0]?.text).toContain('Dear Client 0001,');
    expect(outputs[499]?.text).toContain('Amount: $5000.00');
    expect(elapsed).toBeLessThan(6000);
  }, 30_000);
});
