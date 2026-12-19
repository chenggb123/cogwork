import { describe, expect, test } from 'vitest';

import { CoworkIpcChannel } from '../../../shared/cowork/constants';
import {
  type CoworkWorkingDirectoryCheck,
  CoworkWorkingDirectoryIssue,
} from '../../libs/coworkWorkingDirectory';
import { registerCoworkWorkingDirectoryHandlers } from './workingDirectory';

describe('cowork working directory IPC', () => {
  test('trims and returns the main-process directory check', () => {
    let handler: ((event: unknown, directory: unknown) => unknown) | undefined;
    registerCoworkWorkingDirectoryHandlers({
      ipc: {
        handle: (channel, listener) => {
          expect(channel).toBe(CoworkIpcChannel.CheckWorkingDirectory);
          handler = listener;
        },
      },
      checkDirectory: directory => ({ ok: true, directory }),
    });
    expect(handler?.(null, '  C:\\work\\project  ')).toEqual({
      ok: true,
      directory: 'C:\\work\\project',
    });
  });

  test('rejects empty or oversized paths and maps filesystem failures to unreadable', () => {
    let handler: ((event: unknown, directory: unknown) => unknown) | undefined;
    let throwOnCheck = false;
    registerCoworkWorkingDirectoryHandlers({
      ipc: {
        handle: (_channel, listener) => {
          handler = listener;
        },
      },
      checkDirectory: (directory): CoworkWorkingDirectoryCheck => {
        if (throwOnCheck) throw new Error('EACCES');
        return { ok: true, directory };
      },
    });
    expect(handler?.(null, '   ')).toEqual({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.Missing,
      directory: '',
    });
    expect(handler?.(null, 'x'.repeat(4_097))).toMatchObject({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.Missing,
    });
    throwOnCheck = true;
    expect(handler?.(null, '/restricted/project')).toEqual({
      ok: false,
      issue: CoworkWorkingDirectoryIssue.Unreadable,
      directory: '/restricted/project',
    });
  });
});
