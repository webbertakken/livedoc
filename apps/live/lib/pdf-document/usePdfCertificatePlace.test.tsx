// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "Choosing the place": nothing taken from the pages until the place is asked;
// then a drag chooses the box drawn, a press a box centred on it or the empty signature field it lands in, Enter (the
// Sign tool's placing) a box at the page's centre; the page's fields not read count as none.
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldBehaviour, type PageField, PageReading } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfCertificatePlace } from './usePdfCertificatePlace';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGE = [0, 0, 612, 792] as const;
const FIELD: PageField = {
  name: 'Approval',
  type: 'signature',
  rect: [72, 72, 272, 122],
  value: '',
  on: null,
  onValue: '',
  options: [],
  label: '',
  readOnly: false,
  required: false,
  hidden: false,
  visibility: 'visible',
  id: null,
  multiline: false,
  comb: false,
  maxLength: 0,
  password: false,
  signed: false,
  severalChoices: false,
  ownValue: false,
  behaviour: FieldBehaviour.none(),
};

const choosePlace = vi.fn();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function placing(asked: boolean, fields: () => Promise<readonly PageField[]>) {
  return renderHook(() =>
    usePdfCertificatePlace({ signing: { placing: asked, choosePlace }, engine: { fields } }),
  ).result.current;
}

beforeEach(() => vi.clearAllMocks());

describe('usePdfCertificatePlace', () => {
  it('takes nothing from the pages until the place is asked', () => {
    expect(placing(false, async () => [])).toBeNull();
  });

  it('chooses the box a drag draws, as a dashed rectangle while drawn', async () => {
    const place = placing(true, async () => [])!;
    expect(place.shaping).toMatchObject({ kind: 'rectangle', lineStyle: 'dashed' });
    place.shaping.onShape(
      1,
      { kind: 'rectangle', rect: [100, 100, 300, 160], width: 1 },
      { x: 100, y: 160 },
      PageReading.of(PAGE, 0),
    );
    await settle();
    expect(choosePlace).toHaveBeenCalledWith(
      { kind: 'box', page: 1, rect: [100, 100, 300, 160] },
      'drag',
    );
  });

  it('chooses the empty field a press lands in, else a box centred on it', async () => {
    const place = placing(true, async () => [FIELD])!;
    place.shaping.onShape(0, null, { x: 100, y: 100 }, PageReading.of(PAGE, 0));
    await settle();
    expect(choosePlace).toHaveBeenLastCalledWith({ kind: 'field', name: 'Approval' }, 'field');
    place.shaping.onShape(0, null, { x: 300, y: 400 }, PageReading.of(PAGE, 0));
    await settle();
    expect(choosePlace).toHaveBeenLastCalledWith(
      { kind: 'box', page: 0, rect: [210, 373, 390, 427] },
      'press',
    );
    place.shaping.onShape(0, null, { x: 300, y: 400 }, null);
    await settle();
    expect(choosePlace).toHaveBeenCalledTimes(2);
  });

  it('places by Enter as the Sign tool does, a page whose fields are not read counting none', async () => {
    const place = placing(true, () => Promise.reject(new Error('gone')))!;
    expect(await place.stamping.onStamp(2, { x: 100, y: 100 }, PageReading.of(PAGE, 0))).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] form-fields-failed reason=Error');
    expect(choosePlace).toHaveBeenCalledWith(
      { kind: 'box', page: 2, rect: [10, 73, 190, 127] },
      'key',
    );
  });
});
