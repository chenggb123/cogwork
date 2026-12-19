import type { HostToolProvider } from './dshHostBridgeWiring';
import type { DshHostToolDescriptor } from './dshHostManager';

export const OCR_TOOL_NAME = 'ocr_extract';
export const OCR_TOOL_TIMEOUT_MS = 70_000;
export const OCR_TOOL_DESCRIPTOR: DshHostToolDescriptor = {
  name: OCR_TOOL_NAME,
  description: 'Extract text, layout and tables from an image using the enterprise OCR model. Pass only image data URLs.',
  timeoutMs: OCR_TOOL_TIMEOUT_MS,
  isConcurrencySafe: true,
  inputSchema: {
    type: 'object',
    required: ['image'],
    properties: {
      image: {
        type: 'string',
        description: 'A data:image/... base64 URL for the image to recognize.',
      },
      prompt: {
        type: 'string',
        description: 'Optional extraction emphasis, such as tables, formulas or exact layout.',
      },
      language: {
        type: 'string',
        description: 'Optional expected language: auto, zh or en.',
      },
    },
  },
};

export interface OcrToolResult {
  ok: boolean;
  text?: string;
  modelName?: string;
  adapterKind?: string;
  error?: string;
  errorCode?: string;
}

export function createDshOcrToolProvider(deps: {
  isAvailable: () => boolean;
  recognize: (args: Record<string, unknown>, signal?: AbortSignal) => Promise<OcrToolResult>;
}): HostToolProvider {
  return {
    listDescriptors: () => deps.isAvailable() ? [OCR_TOOL_DESCRIPTOR] : [],
    async execute(toolName, args, context) {
      if (toolName !== OCR_TOOL_NAME) throw new Error(`Unsupported OCR tool: "${toolName}"`);
      const image = typeof args.image === 'string' ? args.image.trim() : '';
      if (!image.startsWith('data:image/')) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ status: 'unavailable', errorCode: 'invalid_image', reason: 'image must be a data:image URL' }),
          }],
          isError: true,
          details: { errorCode: 'invalid_image' },
        };
      }
      const result = await deps.recognize(args, context.signal);
      return {
        content: [{ type: 'text', text: JSON.stringify(result.ok ? result : {
          status: 'unavailable',
          errorCode: result.errorCode ?? 'ocr_failed',
          reason: result.error ?? 'OCR failed',
        }) }],
        ...(result.ok ? {} : { isError: true }),
        details: result.ok
          ? { modelName: result.modelName, adapterKind: result.adapterKind }
          : { errorCode: result.errorCode ?? 'ocr_failed' },
      };
    },
  };
}
