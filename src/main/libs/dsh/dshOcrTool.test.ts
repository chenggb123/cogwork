import { describe, expect, test, vi } from 'vitest';

import {
  createDshOcrToolProvider,
  OCR_TOOL_DESCRIPTOR,
  OCR_TOOL_NAME,
} from './dshOcrTool';

describe('dsh OCR tool provider', () => {
  test('is exposed only when enterprise OCR is available', () => {
    const provider = createDshOcrToolProvider({
      isAvailable: () => false,
      recognize: vi.fn(),
    });
    expect(provider.listDescriptors()).toEqual([]);
  });

  test('validates image input before calling the server proxy', async () => {
    const recognize = vi.fn();
    const provider = createDshOcrToolProvider({
      isAvailable: () => true,
      recognize,
    });
    expect(provider.listDescriptors()).toEqual([OCR_TOOL_DESCRIPTOR]);
    const invalid = await provider.execute(
      OCR_TOOL_NAME,
      { image: 'https://example.test/image.png' },
      { sessionId: 's1', agentId: 'main', callId: 'c1' },
    );
    expect(invalid.isError).toBe(true);
    expect(recognize).not.toHaveBeenCalled();
  });

  test('returns OCR text and model metadata', async () => {
    const recognize = vi.fn(async () => ({
      ok: true,
      text: 'Total: 42',
      modelName: 'Vision OCR',
      adapterKind: 'vision-chat',
    }));
    const provider = createDshOcrToolProvider({
      isAvailable: () => true,
      recognize,
    });
    const result = await provider.execute(
      OCR_TOOL_NAME,
      { image: 'data:image/png;base64,AAAA', prompt: 'Extract tables' },
      { sessionId: 's1', agentId: 'main', callId: 'c1' },
    );
    expect(result.isError).toBeFalsy();
    expect(result.details).toMatchObject({
      modelName: 'Vision OCR',
      adapterKind: 'vision-chat',
    });
    expect(recognize).toHaveBeenCalledWith(
      { image: 'data:image/png;base64,AAAA', prompt: 'Extract tables' },
      undefined,
    );
  });
});
