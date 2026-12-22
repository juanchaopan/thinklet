import { http, HttpResponse } from 'msw';
import { worker } from '../../../testing/network';
import { creditsFromManifests, readComponentCredits } from './credits';
import { ComponentRegistry } from './engine/registry';

const PIANO_CREDIT =
  '钢琴音色：FluidR3_GM（Frank Wen），由 gleitz/midi-js-soundfonts 转成 MP3，CC BY 3.0';

let runs = 0;

function manifest(needs: string[] = [], credit?: string) {
  return {
    needs,
    implements: [],
    scripts: [],
    styles: [],
    ...(credit === undefined ? {} : { credit }),
  };
}

describe('creditsFromManifests', () => {
  it('keeps non-empty credit lines in order and removes duplicates', () => {
    expect(
      creditsFromManifests([
        {},
        { credit: '   ' },
        { credit: '署名 A' },
        { credit: '署名 B' },
        { credit: '署名 A' },
      ]),
    ).toEqual(['署名 A', '署名 B']);
  });
});

describe('readComponentCredits', () => {
  let base: string;
  let registry: ComponentRegistry;

  beforeEach(() => {
    runs += 1;
    base = `/credits-test-${runs}/`;
    registry = new ComponentRegistry();
  });

  it('returns an empty list without network calls when no components are named', async () => {
    let fetched = 0;
    worker.use(
      http.get(`${base}*`, () => {
        fetched += 1;
        return new HttpResponse(null, { status: 404 });
      }),
    );

    expect(await readComponentCredits([], base, registry)).toEqual([]);
    expect(fetched).toBe(0);
  });

  it('follows component needs and deduplicates identical credits across manifests', async () => {
    worker.use(
      http.get(`${base}catalog.json`, () =>
        HttpResponse.json({
          base: ['sound'],
          music: ['piano', 'score', 'keyboard'],
        }),
      ),
      http.get(`${base}:category/:name/component.json`, ({ params }) => {
        const manifests: Record<string, object> = {
          sound: manifest(),
          piano: manifest(['sound'], '音色署名'),
          score: manifest(['piano'], '谱面署名'),
          keyboard: manifest(['piano'], '音色署名'),
        };
        const found = manifests[String(params['name'])];
        return found ? HttpResponse.json(found) : new HttpResponse(null, { status: 404 });
      }),
    );

    expect(await readComponentCredits(['score', 'keyboard', 'piano'], base, registry)).toEqual([
      '音色署名',
      '谱面署名',
    ]);
  });

  it('skips unknown or unreadable components instead of failing', async () => {
    worker.use(
      http.get(`${base}catalog.json`, () => HttpResponse.json({ music: ['piano'] })),
      http.get(`${base}music/piano/component.json`, () =>
        HttpResponse.json(manifest([], '钢琴署名')),
      ),
    );

    expect(await readComponentCredits(['unknown-component', 'piano'], base, registry)).toEqual([
      '钢琴署名',
    ]);
  });

  it('reads the real published piano credit from lesson/components', async () => {
    expect(await readComponentCredits(['score', 'piano'], '/lesson/components/', registry)).toEqual(
      [PIANO_CREDIT],
    );
  });
});
